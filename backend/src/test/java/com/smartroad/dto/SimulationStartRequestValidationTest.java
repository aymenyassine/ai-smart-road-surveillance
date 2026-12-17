package com.smartroad.dto;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

class SimulationStartRequestValidationTest {

    private static Validator validator;
    private static jakarta.validation.ValidatorFactory validatorFactory;

    @BeforeAll
    static void createValidator() {
        validatorFactory = Validation.buildDefaultValidatorFactory();
        validator = validatorFactory.getValidator();
    }

    @AfterAll
    static void closeValidator() {
        validatorFactory.close();
    }

    @Test
    void acceptsSupportedLocationAndCameraBoundaryValues() {
        SimulationStartRequest request = new SimulationStartRequest(
                85.0,
                180.0,
                1500,
                50,
                List.of(new SimulationCameraRequest(
                        "camera_1", 85.0, 180.0, 100.0, 360.0, 90.0, 179.0
                ))
        );

        assertThat(validator.validate(request)).isEmpty();
    }

    @Test
    void rejectsInvalidLocationRadiusAndVehicleCount() {
        SimulationStartRequest request = new SimulationStartRequest(
                85.1,
                -180.1,
                249,
                51,
                List.of(validCamera())
        );

        assertThat(validator.validate(request))
                .extracting(violation -> violation.getPropertyPath().toString())
                .contains("latitude", "longitude", "radiusMeters", "vehicleCount");
    }

    @Test
    void rejectsMissingOrTooManyCameras() {
        SimulationStartRequest noCameras = new SimulationStartRequest(
                33.5, -7.6, 500, 5, List.of()
        );
        SimulationStartRequest tooManyCameras = new SimulationStartRequest(
                33.5,
                -7.6,
                500,
                5,
                List.of(validCamera(), validCamera(), validCamera(), validCamera(),
                        validCamera(), validCamera(), validCamera(), validCamera(), validCamera())
        );

        assertThat(validator.validate(noCameras))
                .extracting(violation -> violation.getPropertyPath().toString())
                .contains("cameras");
        assertThat(validator.validate(tooManyCameras))
                .extracting(violation -> violation.getPropertyPath().toString())
                .contains("cameras");
    }

    @Test
    void cascadesValidationToCameraCoordinatesAndOptics() {
        SimulationCameraRequest camera = new SimulationCameraRequest(
                "invalid/id", 85.1, 180.1, 0.0, 361.0, -91.0, 180.0
        );
        SimulationStartRequest request = new SimulationStartRequest(
                33.5, -7.6, 500, 5, List.of(camera)
        );

        assertThat(validator.validate(request))
                .extracting(violation -> violation.getPropertyPath().toString())
                .contains("cameras[0].id", "cameras[0].latitude", "cameras[0].longitude",
                        "cameras[0].height", "cameras[0].yaw", "cameras[0].pitch", "cameras[0].fov");
    }

    private static SimulationCameraRequest validCamera() {
        return new SimulationCameraRequest("camera_1", 33.586, -7.635, 6.0, 0.0, -20.0, 70.0);
    }
}
