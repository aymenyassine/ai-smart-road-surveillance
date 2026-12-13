package com.smartroad.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;
import java.util.concurrent.TimeUnit;

@Service
public class GodotProcessService {
    @Value("${smartroad.godot.enabled:true}") private boolean enabled;
    @Value("${smartroad.godot.executable:godot}") private String executable;
    @Value("${smartroad.godot.project-path:../env/godot/simple_godot_car_simulation}") private String projectPath;
    private Process process;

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
            process = new ProcessBuilder(List.of(executable, "--path", project.toString(), scene))
                    .directory(project.toFile()).redirectErrorStream(true).inheritIO().start();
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
