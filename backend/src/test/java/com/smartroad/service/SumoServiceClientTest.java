package com.smartroad.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.config.SumoServiceProperties;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.smartroad.dto.SimulationCameraRequest;
import com.smartroad.dto.SimulationStartRequest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SumoServiceClientTest {

    private HttpServer server;
    private final List<String> paths = new ArrayList<>();
    private final List<String> bodies = new ArrayList<>();
    private final List<String> authorizationHeaders = new ArrayList<>();
    private int responseStatus = 200;
    private SumoServiceClient client;

    @Test
    void refusesToConstructWithoutConfiguredServiceToken() {
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> new SumoServiceClient(
                new ObjectMapper(), new SumoServiceProperties("http://127.0.0.1:8090", " ")
        )).isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("SUMO_SERVICE_TOKEN");
    }

    @BeforeEach
    void startStubServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", this::respond);
        server.start();
        client = new SumoServiceClient(
                new ObjectMapper(),
                new SumoServiceProperties("http://127.0.0.1:" + server.getAddress().getPort(),
                        "unit-test-sumo-service-token-please")
        );
    }

    @AfterEach
    void stopStubServer() {
        server.stop(0);
    }

    @Test
    void preparePostsTypedLocationTrafficAndCameraConfiguration() {
        SimulationStartRequest request = new SimulationStartRequest(
                33.586,
                -7.635,
                500,
                5,
                List.of(new SimulationCameraRequest("cam-1", 33.5861, -7.6328, 6.0, 30.0, -10.0, 70.0))
        );

        SumoServiceClient.SumoStatusResponse result = client.prepare(request);

        assertThat(result.status()).isEqualTo("PREPARED");
        assertThat(result.vehicleCount()).isEqualTo(5);
        assertThat(result.cameraCount()).isEqualTo(1);
        assertThat(paths).containsExactly("/prepare");
        assertThat(authorizationHeaders).containsExactly("Bearer unit-test-sumo-service-token-please");
        assertThat(bodies).hasSize(1);
        assertThat(bodies.get(0)).contains("\"latitude\":33.586", "\"radiusMeters\":500",
                "\"vehicleCount\":5", "\"id\":\"cam-1\"", "\"yaw\":30.0");
    }

    @Test
    void lifecycleMethodsCallOnlyTheirTypedSumoRoutes() {
        client.start();
        client.pause();
        client.resume();
        client.stop();

        assertThat(paths).containsExactly("/start", "/pause", "/resume", "/stop");
        assertThat(bodies).containsExactly("{}", "{}", "{}", "{}");
        assertThat(authorizationHeaders).containsExactly(
                "Bearer unit-test-sumo-service-token-please", "Bearer unit-test-sumo-service-token-please",
                "Bearer unit-test-sumo-service-token-please", "Bearer unit-test-sumo-service-token-please"
        );
    }

    @Test
    void nonSuccessStatusBecomesControlledServiceError() {
        responseStatus = 400;

        assertThatThrownBy(client::pause)
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("invalid state");
    }

    private void respond(HttpExchange exchange) throws IOException {
        paths.add(exchange.getRequestURI().getPath());
        bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
        authorizationHeaders.add(exchange.getRequestHeaders().getFirst("Authorization"));
        byte[] payload = "{\"status\":\"PREPARED\",\"error\":null,\"vehicleCount\":5,\"cameraCount\":1}"
                .getBytes(StandardCharsets.UTF_8);
        if (responseStatus != 200) {
            payload = "{\"error\":\"invalid state\"}".getBytes(StandardCharsets.UTF_8);
        }
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(responseStatus, payload.length);
        exchange.getResponseBody().write(payload);
        exchange.close();
    }
}
