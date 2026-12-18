package com.smartroad.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.SumoServiceProperties;
import com.smartroad.dto.SimulationStartRequest;
import com.smartroad.dto.SimulationVehicleResponse;
import com.smartroad.dto.SimulationVehiclesResponse;
import com.smartroad.exception.SimulationServiceUnavailableException;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

@Service
public class SumoServiceClient {
    private static final Logger log = LoggerFactory.getLogger(SumoServiceClient.class);
    private final HttpClient httpClient;
    private final ObjectMapper objectMapper;
    private final URI baseUri;
    private final String serviceToken;

    public SumoServiceClient(ObjectMapper objectMapper, SumoServiceProperties properties) {
        this.objectMapper = objectMapper;
        this.baseUri = URI.create(properties.baseUrl());
        this.serviceToken = properties.serviceToken();
        if (this.serviceToken.isBlank()) {
            throw new IllegalStateException("SUMO_SERVICE_TOKEN must be configured");
        }
        this.httpClient = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    }

    public SumoStatusResponse prepare(SimulationStartRequest request) {
        return post("/prepare", request, SumoStatusResponse.class, Duration.ofSeconds(360));
    }

    public SumoStatusResponse start() { return post("/start", "{}", SumoStatusResponse.class, Duration.ofSeconds(15)); }
    public SumoStatusResponse pause() { return post("/pause", "{}", SumoStatusResponse.class, Duration.ofSeconds(5)); }
    public SumoStatusResponse resume() { return post("/resume", "{}", SumoStatusResponse.class, Duration.ofSeconds(5)); }
    public SumoStatusResponse stop() { return post("/stop", "{}", SumoStatusResponse.class, Duration.ofSeconds(10)); }
    public SumoStatusResponse status() { return get("/status", SumoStatusResponse.class); }

    public SimulationVehiclesResponse vehicles() {
        try {
            SumoVehiclesPayload payload = get("/vehicles", SumoVehiclesPayload.class);
            if (payload == null || payload.vehicles() == null) {
                return new SimulationVehiclesResponse(0.0, true, List.of());
            }
            List<SimulationVehicleResponse> mapped = payload.vehicles().stream()
                    .map(vehicle -> new SimulationVehicleResponse(
                            vehicle.id(),
                            vehicle.latitude(),
                            vehicle.longitude(),
                            vehicle.angle(),
                            vehicle.length(),
                            vehicle.plate(),
                            vehicle.vtype()
                    ))
                    .toList();
            return new SimulationVehiclesResponse(payload.time(), payload.finished(), mapped);
        } catch (IllegalStateException | SimulationServiceUnavailableException exception) {
            log.debug("SUMO live vehicles unavailable: {}", exception.getMessage());
            return new SimulationVehiclesResponse(0.0, true, List.of());
        }
    }

    private <T> T post(String path, Object body, Class<T> resultType, Duration timeout) {
        try {
            String json = body instanceof String raw ? raw : objectMapper.writeValueAsString(body);
            HttpRequest request = HttpRequest.newBuilder(baseUri.resolve(path)).timeout(timeout)
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + serviceToken)
                    .POST(HttpRequest.BodyPublishers.ofString(json)).build();
            return decode(httpClient.send(request, HttpResponse.BodyHandlers.ofString()), resultType);
        } catch (IOException exception) {
            throw new IllegalStateException("SUMO service request failed", exception);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("SUMO service request interrupted", exception);
        }
    }

    private <T> T get(String path, Class<T> resultType) {
        try {
            HttpRequest request = HttpRequest.newBuilder(baseUri.resolve(path)).timeout(Duration.ofSeconds(5))
                    .header("Authorization", "Bearer " + serviceToken).GET().build();
            return decode(httpClient.send(request, HttpResponse.BodyHandlers.ofString()), resultType);
        } catch (IOException exception) {
            throw new IllegalStateException("SUMO service request failed", exception);
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("SUMO service request interrupted", exception);
        }
    }

    private <T> T decode(HttpResponse<String> response, Class<T> resultType) throws IOException {
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            String message = objectMapper.readValue(response.body(), SumoErrorResponse.class).error();
            String safeMessage = message == null || message.isBlank() ? "SUMO service rejected the request" : message;
            if (response.statusCode() == 400) throw new IllegalArgumentException(safeMessage);
            throw new SimulationServiceUnavailableException(safeMessage);
        }
        return objectMapper.readValue(response.body(), resultType);
    }

    public record SumoStatusResponse(String status, String error, int vehicleCount, int cameraCount) { }
    private record SumoErrorResponse(String error) { }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record SumoVehiclesPayload(double time, boolean finished, List<SumoVehiclePayload> vehicles) { }

    @JsonIgnoreProperties(ignoreUnknown = true)
    private record SumoVehiclePayload(
            String id,
            double latitude,
            double longitude,
            double angle,
            double length,
            String plate,
            String vtype
    ) { }
}
