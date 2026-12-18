package com.smartroad.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import com.smartroad.config.SumoServiceProperties;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Service
public class GodotProcessService {
    private final boolean enabled;
    private final String executable;
    private final String projectPath;
    private final String aiWorkerUrl;
    private final SumoServiceProperties sumoServiceProperties;
    private Process process;

    public GodotProcessService(
            @Value("${smartroad.godot.enabled:true}") boolean enabled,
            @Value("${smartroad.godot.executable:godot}") String executable,
            @Value("${smartroad.godot.project-path:../env/godot/simple_godot_car_simulation}") String projectPath,
            @Value("${smartroad.godot.ai-worker-url:http://127.0.0.1:8001}") String aiWorkerUrl,
            SumoServiceProperties sumoServiceProperties
    ) {
        this.enabled = enabled;
        this.executable = executable;
        this.projectPath = projectPath;
        this.aiWorkerUrl = aiWorkerUrl;
        this.sumoServiceProperties = sumoServiceProperties;
    }

    public synchronized void start(String scenario) {
        if (!enabled || isRunning()) return;
        Path project = Paths.get(projectPath).toAbsolutePath().normalize();
        if (!Files.exists(project.resolve("project.godot")))
            throw new IllegalStateException("Projet Godot introuvable: " + project);
        try {
            String scene = "scenes/main/maarif.tscn";
            if (scenario == null || !scenario.toLowerCase().contains("maarif")) {
                scene = "scenes/main/surveillance.tscn";
            }
            ProcessBuilder builder = new ProcessBuilder(List.of(executable, "--path", project.toString(), scene))
                    .directory(project.toFile()).redirectErrorStream(true).inheritIO();
            builder.environment().put("SMARTROAD_SUMO_URL", sumoServiceProperties.baseUrl());
            builder.environment().put("SMARTROAD_SUMO_TOKEN", sumoServiceProperties.serviceToken());
            builder.environment().put("SMARTROAD_AI_WORKER_URL", aiWorkerUrl);
            process = builder.start();
        } catch (IOException e) {
            throw new IllegalStateException("Impossible de démarrer Godot. Vérifiez GODOT_EXECUTABLE.", e);
        }
    }

    public synchronized void stop() {
        if (process != null && process.isAlive()) {
            process.destroy();
            try { if (!process.waitFor(5, TimeUnit.SECONDS)) process.destroyForcibly(); }
            catch (InterruptedException e) { Thread.currentThread().interrupt(); process.destroyForcibly(); }
        }
        process = null;
    }

    public synchronized boolean isRunning() { return process != null && process.isAlive(); }
}
