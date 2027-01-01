package com.smartroad.service;

import com.smartroad.domain.Camera;
import com.smartroad.dto.CameraCreateRequest;
import com.smartroad.dto.CameraResponse;
import com.smartroad.dto.CameraUpdateRequest;
import com.smartroad.dto.SimulationCameraRequest;
import com.smartroad.exception.CameraAlreadyExistsException;
import com.smartroad.exception.CameraNotFoundException;
import com.smartroad.mapper.CameraMapper;
import com.smartroad.repository.CameraRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class CameraServiceTest {

    private static final Instant CREATED_AT = Instant.parse("2026-04-20T09:00:00Z");

    @Mock
    private CameraRepository cameraRepository;

    private CameraService cameraService;

    @BeforeEach
    void setUp() {
        cameraService = new CameraService(cameraRepository, new CameraMapper());
    }

    @Test
    void listCamerasActiveOnlyTrueReturnsOnlyActiveCameras() {
        Camera activeCamera = buildCamera("cam-casa-01", "Casablanca Nord", true);
        when(cameraRepository.findByActiveTrueOrderByIdAsc()).thenReturn(List.of(activeCamera));

        List<CameraResponse> responses = cameraService.listCameras(true);

        assertThat(responses).hasSize(1);
        assertThat(responses.get(0).id()).isEqualTo("cam-casa-01");
        assertThat(responses.get(0).active()).isTrue();
        verify(cameraRepository).findByActiveTrueOrderByIdAsc();
        verify(cameraRepository, never()).findAllByOrderByIdAsc();
    }

    @Test
    void listCamerasActiveOnlyFalseReturnsAllCameras() {
        Camera activeCamera = buildCamera("cam-casa-01", "Casablanca Nord", true);
        Camera inactiveCamera = buildCamera("cam-rabat-02", "Rabat Sud", false);
        when(cameraRepository.findAllByOrderByIdAsc()).thenReturn(List.of(activeCamera, inactiveCamera));

        List<CameraResponse> responses = cameraService.listCameras(false);

        assertThat(responses).hasSize(2);
        assertThat(responses).extracting(CameraResponse::id)
                .containsExactly("cam-casa-01", "cam-rabat-02");
        verify(cameraRepository).findAllByOrderByIdAsc();
        verify(cameraRepository, never()).findByActiveTrueOrderByIdAsc();
    }

    @Test
    void getCameraWhenExistsReturnsCameraResponse() {
        Camera camera = buildCamera("cam-casa-01", "Casablanca Nord", true);
        when(cameraRepository.findById("cam-casa-01")).thenReturn(Optional.of(camera));

        CameraResponse response = cameraService.getCamera(" cam-casa-01 ");

        assertThat(response.id()).isEqualTo("cam-casa-01");
        assertThat(response.nom()).isEqualTo("Casablanca Nord");
        assertThat(response.latitude()).isEqualTo(33.5731);
        assertThat(response.longitude()).isEqualTo(-7.5898);
        assertThat(response.createdAt()).isEqualTo(CREATED_AT);
    }

    @Test
    void getCameraWhenNotFoundThrowsCameraNotFoundException() {
        when(cameraRepository.findById("cam-inconnue")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> cameraService.getCamera("cam-inconnue"))
                .isInstanceOf(CameraNotFoundException.class)
                .hasMessageContaining("cam-inconnue");
    }

    @Test
    void getCameraWhenBlankIdThrowsCameraNotFoundException() {
        assertThatThrownBy(() -> cameraService.getCamera("   "))
                .isInstanceOf(CameraNotFoundException.class);

        verifyNoInteractions(cameraRepository);
    }

    @Test
    void createCameraPersistsAndReturnsCreatedResponse() {
        CameraCreateRequest request = new CameraCreateRequest(
                " cam-tanger-01 ",
                "Tanger Port",
                35.7595,
                -5.8340,
                8.5,
                45.0,
                -15.0,
                80.0,
                true
        );
        when(cameraRepository.existsById("cam-tanger-01")).thenReturn(false);
        when(cameraRepository.save(any(Camera.class))).thenAnswer(invocation -> {
            Camera saved = invocation.getArgument(0);
            ReflectionTestUtils.setField(saved, "createdAt", CREATED_AT);
            return saved;
        });

        CameraResponse response = cameraService.create(request);

        assertThat(response.id()).isEqualTo("cam-tanger-01");
        assertThat(response.nom()).isEqualTo("Tanger Port");
        assertThat(response.latitude()).isEqualTo(35.7595);
        assertThat(response.longitude()).isEqualTo(-5.8340);
        assertThat(response.hauteur()).isEqualTo(8.5);
        assertThat(response.yaw()).isEqualTo(45.0);
        assertThat(response.pitch()).isEqualTo(-15.0);
        assertThat(response.fov()).isEqualTo(80.0);
        assertThat(response.active()).isTrue();
        assertThat(response.createdAt()).isEqualTo(CREATED_AT);

        ArgumentCaptor<Camera> captor = ArgumentCaptor.forClass(Camera.class);
        verify(cameraRepository).save(captor.capture());
        assertThat(captor.getValue().getId()).isEqualTo("cam-tanger-01");
    }

    @Test
    void createCameraWhenIdAlreadyExistsThrowsCameraAlreadyExistsException() {
        CameraCreateRequest request = new CameraCreateRequest(
                "cam-casa-01",
                "Casablanca Nord",
                33.5731,
                -7.5898,
                null,
                null,
                null,
                null,
                true
        );
        when(cameraRepository.existsById("cam-casa-01")).thenReturn(true);

        assertThatThrownBy(() -> cameraService.create(request))
                .isInstanceOf(CameraAlreadyExistsException.class)
                .hasMessageContaining("cam-casa-01");

        verify(cameraRepository, never()).save(any(Camera.class));
    }

    @Test
    void updateCameraUpdatesFieldsAndReturnsUpdatedResponse() {
        Camera existing = buildCamera("cam-casa-01", "Casablanca Nord", true);
        CameraUpdateRequest request = new CameraUpdateRequest(
                "Casablanca Centre",
                33.5899,
                -7.6039,
                10.0,
                90.0,
                -25.0,
                75.0,
                false
        );
        when(cameraRepository.findById("cam-casa-01")).thenReturn(Optional.of(existing));
        when(cameraRepository.save(any(Camera.class))).thenAnswer(invocation -> invocation.getArgument(0));

        CameraResponse response = cameraService.update("cam-casa-01", request);

        assertThat(response.id()).isEqualTo("cam-casa-01");
        assertThat(response.nom()).isEqualTo("Casablanca Centre");
        assertThat(response.latitude()).isEqualTo(33.5899);
        assertThat(response.longitude()).isEqualTo(-7.6039);
        assertThat(response.hauteur()).isEqualTo(10.0);
        assertThat(response.yaw()).isEqualTo(90.0);
        assertThat(response.pitch()).isEqualTo(-25.0);
        assertThat(response.fov()).isEqualTo(75.0);
        assertThat(response.active()).isFalse();
        verify(cameraRepository).save(existing);
    }

    @Test
    void updateCameraWhenNotFoundThrowsCameraNotFoundException() {
        CameraUpdateRequest request = new CameraUpdateRequest(
                "Casablanca Centre",
                33.5899,
                -7.6039,
                null,
                null,
                null,
                null,
                true
        );
        when(cameraRepository.findById("cam-inexistante")).thenReturn(Optional.empty());

        assertThatThrownBy(() -> cameraService.update("cam-inexistante", request))
                .isInstanceOf(CameraNotFoundException.class)
                .hasMessageContaining("cam-inexistante");

        verify(cameraRepository, never()).save(any(Camera.class));
    }

    @Test
    void upsertForSimulationCreatesActiveCameraWithRequestedPositionAndOptics() {
        SimulationCameraRequest request = new SimulationCameraRequest(
                "simulation-cam-1", 35.7595, -5.8340, 8.5, 45.0, -15.0, 80.0
        );
        when(cameraRepository.findById(request.id())).thenReturn(Optional.empty());
        when(cameraRepository.existsById(request.id())).thenReturn(false);
        when(cameraRepository.save(any(Camera.class))).thenAnswer(invocation -> {
            Camera saved = invocation.getArgument(0);
            ReflectionTestUtils.setField(saved, "createdAt", CREATED_AT);
            return saved;
        });

        CameraResponse response = cameraService.upsertForSimulation(request);

        assertThat(response.id()).isEqualTo("simulation-cam-1");
        assertThat(response.latitude()).isEqualTo(35.7595);
        assertThat(response.longitude()).isEqualTo(-5.8340);
        assertThat(response.hauteur()).isEqualTo(8.5);
        assertThat(response.yaw()).isEqualTo(45.0);
        assertThat(response.pitch()).isEqualTo(-15.0);
        assertThat(response.fov()).isEqualTo(80.0);
        assertThat(response.active()).isTrue();
        ArgumentCaptor<Camera> captor = ArgumentCaptor.forClass(Camera.class);
        verify(cameraRepository).save(captor.capture());
        assertThat(captor.getValue().getNom()).isEqualTo("Simulation simulation-cam-1");
    }

    @Test
    void upsertForSimulationUpdatesExistingCameraWithLatestConfiguration() {
        SimulationCameraRequest request = new SimulationCameraRequest(
                "camera-existing", 33.5861, -7.6328, 7.0, 25.0, -12.0, 65.0
        );
        Camera existing = buildCamera("camera-existing", "Old name", false);
        when(cameraRepository.findById(request.id())).thenReturn(Optional.of(existing));
        when(cameraRepository.existsById(request.id())).thenReturn(true);
        when(cameraRepository.save(existing)).thenReturn(existing);

        CameraResponse response = cameraService.upsertForSimulation(request);

        assertThat(response.nom()).isEqualTo("Simulation camera-existing");
        assertThat(response.latitude()).isEqualTo(33.5861);
        assertThat(response.longitude()).isEqualTo(-7.6328);
        assertThat(response.hauteur()).isEqualTo(7.0);
        assertThat(response.yaw()).isEqualTo(25.0);
        assertThat(response.pitch()).isEqualTo(-12.0);
        assertThat(response.fov()).isEqualTo(65.0);
        assertThat(response.active()).isTrue();
        verify(cameraRepository).save(existing);
    }

    private Camera buildCamera(String id, String nom, boolean active) {
        Camera camera = new Camera(id, nom, 33.5731, -7.5898, 6.0, 0.0, -20.0, 70.0, active);
        ReflectionTestUtils.setField(camera, "createdAt", CREATED_AT);
        return camera;
    }
}
