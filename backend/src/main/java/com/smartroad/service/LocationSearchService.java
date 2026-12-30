package com.smartroad.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.dto.LocationSearchResult;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** On-demand, rate-limited access to a Nominatim-compatible search endpoint. */
@Service
public class LocationSearchService {
    private static final long REQUEST_INTERVAL_NANOS = Duration.ofSeconds(1).toNanos();
    private static final long CACHE_TTL_NANOS = Duration.ofHours(24).toNanos();
    private static final int MAX_CACHE_ENTRIES = 256;
    private static final int MAX_RESPONSE_BYTES = 256 * 1024;
    private static final int MAX_RESULTS = 5;
    private static final String USER_AGENT = "SmartRoad/1.0 (academic traffic supervision location search)";

    private final URI searchEndpoint;
    private final ObjectMapper mapper = new ObjectMapper();
    private final Map<String, CachedResults> cache = new LinkedHashMap<>(16, 0.75f, true);
    private Long lastRequestNanos;

    public LocationSearchService(@Value("${smartroad.geocoding.base-url}") String baseUrl) {
        URI base = URI.create(baseUrl.trim());
        if (base.getHost() == null || base.getUserInfo() != null || base.getQuery() != null
                || base.getFragment() != null || !("https".equalsIgnoreCase(base.getScheme())
                || "http".equalsIgnoreCase(base.getScheme()))) {
            throw new IllegalStateException("GEOCODING_BASE_URL doit être une URL HTTP(S) absolue sans identifiants");
        }
        searchEndpoint = URI.create(base.toString().replaceAll("/+$", "") + "/search");
    }

    public List<LocationSearchResult> search(String query) {
        if (query == null || query.chars().anyMatch(Character::isISOControl)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Recherche invalide");
        }
        String normalized = query.strip().replaceAll("\\s+", " ");
        if (normalized.length() < 3 || normalized.length() > 200) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Saisissez entre 3 et 200 caractères");
        }
        String cacheKey = normalized.toLowerCase(Locale.ROOT);
        synchronized (this) {
            long now = System.nanoTime();
            CachedResults cached = cache.get(cacheKey);
            if (cached != null && now - cached.createdAtNanos() < CACHE_TTL_NANOS) {
                return cached.results();
            }
            if (cached != null) {
                cache.remove(cacheKey);
            }
            if (lastRequestNanos != null && now - lastRequestNanos < REQUEST_INTERVAL_NANOS) {
                throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Patientez une seconde avant une nouvelle recherche");
            }
            lastRequestNanos = now;
        }

        List<LocationSearchResult> results = fetch(normalized);
        synchronized (this) {
            cache.put(cacheKey, new CachedResults(results, System.nanoTime()));
            if (cache.size() > MAX_CACHE_ENTRIES) {
                cache.remove(cache.keySet().iterator().next());
            }
        }
        return results;
    }

    private List<LocationSearchResult> fetch(String query) {
        String encoded = URLEncoder.encode(query, StandardCharsets.UTF_8);
        URI uri = URI.create(searchEndpoint + "?format=jsonv2&limit=" + MAX_RESULTS + "&accept-language=fr&q=" + encoded);
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) uri.toURL().openConnection();
            connection.setConnectTimeout(4000);
            connection.setReadTimeout(8000);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("User-Agent", USER_AGENT);
            connection.setRequestProperty("Accept", "application/json");
            if (connection.getResponseCode() != 200) {
                throw unavailable();
            }
            try (InputStream body = connection.getInputStream()) {
                byte[] bytes = body.readNBytes(MAX_RESPONSE_BYTES + 1);
                if (bytes.length > MAX_RESPONSE_BYTES) {
                    throw unavailable();
                }
                JsonNode root = mapper.readTree(bytes);
                if (root == null || !root.isArray()) {
                    throw unavailable();
                }
                List<LocationSearchResult> results = new ArrayList<>();
                for (JsonNode item : root) {
                    LocationSearchResult result = parseResult(item);
                    if (result != null) {
                        results.add(result);
                    }
                    if (results.size() == MAX_RESULTS) {
                        break;
                    }
                }
                return List.copyOf(results);
            }
        } catch (IOException exception) {
            throw unavailable();
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private static LocationSearchResult parseResult(JsonNode item) {
        String label = item.path("display_name").asText("").strip();
        if (label.isEmpty() || label.length() > 512) {
            return null;
        }
        try {
            double latitude = Double.parseDouble(item.path("lat").asText());
            double longitude = Double.parseDouble(item.path("lon").asText());
            if (!Double.isFinite(latitude) || !Double.isFinite(longitude)
                    || latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
                return null;
            }
            return new LocationSearchResult(label, latitude, longitude);
        } catch (NumberFormatException exception) {
            return null;
        }
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Recherche de lieux temporairement indisponible");
    }

    private record CachedResults(List<LocationSearchResult> results, long createdAtNanos) {
    }
}
