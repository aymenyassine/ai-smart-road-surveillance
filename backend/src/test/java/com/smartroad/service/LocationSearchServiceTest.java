package com.smartroad.service;

import com.smartroad.dto.LocationSearchResult;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class LocationSearchServiceTest {
    private HttpServer server;
    private LocationSearchService service;
    private final AtomicInteger requests = new AtomicInteger();
    private final AtomicInteger responseStatus = new AtomicInteger(200);
    private final AtomicReference<URI> requestedUri = new AtomicReference<>();
    private final AtomicReference<String> userAgent = new AtomicReference<>();

    @BeforeEach
    void startGeocoder() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/search", exchange -> {
            requests.incrementAndGet();
            requestedUri.set(exchange.getRequestURI());
            userAgent.set(exchange.getRequestHeaders().getFirst("User-Agent"));
            byte[] body = """
                    [{"display_name":"Casablanca, Maroc","lat":"33.5731","lon":"-7.5898"}]
                    """.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(responseStatus.get(), body.length);
            try (var output = exchange.getResponseBody()) {
                output.write(body);
            }
        });
        server.start();
        service = new LocationSearchService("http://127.0.0.1:" + server.getAddress().getPort());
    }

    @AfterEach
    void stopGeocoder() {
        if (server != null) server.stop(0);
    }

    @Test
    void returnsCoordinatesAndCachesRepeatedSearches() {
        List<LocationSearchResult> results = service.search("Casablanca");

        assertThat(results).hasSize(1);
        assertThat(results.getFirst().label()).isEqualTo("Casablanca, Maroc");
        assertThat(results.getFirst().latitude()).isEqualTo(33.5731);
        assertThat(results.getFirst().longitude()).isEqualTo(-7.5898);
        assertThat(requestedUri.get().getPath()).isEqualTo("/search");
        assertThat(URLDecoder.decode(requestedUri.get().getRawQuery(), StandardCharsets.UTF_8))
                .contains("Casablanca");
        assertThat(userAgent.get()).isNotBlank();
        assertThat(service.search("Casablanca")).isEqualTo(results);
        assertThat(requests).hasValue(1);
    }

    @Test
    void rejectsInvalidQueriesWithoutContactingProvider() {
        assertThatThrownBy(() -> service.search(" "))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST));
        assertThat(requests).hasValue(0);
    }

    @Test
    void limitsDistinctUncachedQueries() {
        service.search("Casablanca");
        assertThatThrownBy(() -> service.search("Rabat"))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
        assertThat(requests).hasValue(1);
    }

    @Test
    void reportsProviderFailuresWithoutExposingProviderResponse() {
        responseStatus.set(503);
        assertThatThrownBy(() -> service.search("Casablanca"))
                .isInstanceOfSatisfying(ResponseStatusException.class,
                        ex -> assertThat(ex.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE));
    }
}
