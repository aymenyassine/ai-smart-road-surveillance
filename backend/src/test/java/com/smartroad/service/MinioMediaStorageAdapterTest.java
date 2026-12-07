package com.smartroad.service;

import com.smartroad.config.SmartRoadMinioProperties;
import com.smartroad.exception.MediaNotFoundException;
import com.smartroad.exception.MediaStorageUnavailableException;
import io.minio.GetPresignedObjectUrlArgs;
import io.minio.MinioClient;
import io.minio.StatObjectArgs;
import io.minio.StatObjectResponse;
import io.minio.errors.ErrorResponseException;
import io.minio.messages.ErrorResponse;
import okhttp3.Protocol;
import okhttp3.Request;
import okhttp3.Response;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.NullAndEmptySource;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.io.IOException;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MinioMediaStorageAdapterTest {

    private static final String BUCKET = "captures";

    @Mock
    private MinioClient minioClient;

    private SmartRoadMinioProperties validProperties;
    private MinioMediaStorageAdapter adapter;

    @BeforeEach
    void setUp() {
        validProperties = new SmartRoadMinioProperties(
                "http://localhost:9000",
                "minioadmin",
                "miniosecret",
                BUCKET,
                "references",
                300
        );
        adapter = MinioMediaStorageAdapter.withClient(validProperties, minioClient);
    }

    @Test
    void generatePresignedGetUrlWhenObjectExistsReturnsPresignedUrlResult() throws Exception {
        String rawKey = "/detections/2026/04/20/evt-001.jpg";
        String expectedKey = "detections/2026/04/20/evt-001.jpg";
        String expectedUrl = "http://localhost:9000/captures/detections/2026/04/20/evt-001.jpg?X-Amz-Signature=abc";

        when(minioClient.statObject(any(StatObjectArgs.class))).thenReturn(mock(StatObjectResponse.class));
        when(minioClient.getPresignedObjectUrl(any(GetPresignedObjectUrlArgs.class))).thenReturn(expectedUrl);

        Instant before = Instant.now();
        PresignedUrlResult result = adapter.generatePresignedGetUrl(BUCKET, rawKey);
        Instant after = Instant.now();

        assertThat(result.url()).isEqualTo(expectedUrl);
        assertThat(result.objectKey()).isEqualTo(expectedKey);
        assertThat(result.expiresAt())
                .isAfterOrEqualTo(before.plusSeconds(300))
                .isBeforeOrEqualTo(after.plusSeconds(300));

        ArgumentCaptor<StatObjectArgs> statCaptor = ArgumentCaptor.forClass(StatObjectArgs.class);
        verify(minioClient).statObject(statCaptor.capture());
        assertThat(statCaptor.getValue().bucket()).isEqualTo(BUCKET);
        assertThat(statCaptor.getValue().object()).isEqualTo(expectedKey);

        ArgumentCaptor<GetPresignedObjectUrlArgs> urlCaptor = ArgumentCaptor.forClass(GetPresignedObjectUrlArgs.class);
        verify(minioClient).getPresignedObjectUrl(urlCaptor.capture());
        assertThat(urlCaptor.getValue().bucket()).isEqualTo(BUCKET);
        assertThat(urlCaptor.getValue().object()).isEqualTo(expectedKey);
        assertThat(urlCaptor.getValue().expiry()).isEqualTo(300);
    }

    @ParameterizedTest
    @NullAndEmptySource
    @ValueSource(strings = {"   ", "///", " / "})
    void generatePresignedGetUrlWithBlankOrSlashOnlyKeyThrowsMediaNotFoundException(String invalidKey) {
        assertThatThrownBy(() -> adapter.generatePresignedGetUrl(BUCKET, invalidKey))
                .isInstanceOf(MediaNotFoundException.class);

        verifyNoInteractions(minioClient);
    }

    @Test
    void generatePresignedGetUrlWhenMinioConfigMissingThrowsMediaStorageUnavailableException() {
        SmartRoadMinioProperties missingConfig = new SmartRoadMinioProperties(
                "",
                "",
                "",
                BUCKET,
                "references",
                300
        );
        MinioMediaStorageAdapter unconfiguredAdapter = MinioMediaStorageAdapter.withClient(missingConfig, minioClient);

        assertThatThrownBy(() -> unconfiguredAdapter.generatePresignedGetUrl(BUCKET, "detections/img.jpg"))
                .isInstanceOf(MediaStorageUnavailableException.class)
                .hasMessageContaining("non configuré");

        verifyNoInteractions(minioClient);
    }

    @Test
    void generatePresignedGetUrlWhenNoSuchKeyThrowsMediaNotFoundException() throws Exception {
        ErrorResponse errorResponse = mock(ErrorResponse.class);
        when(errorResponse.code()).thenReturn("NoSuchKey");
        ErrorResponseException ex = mock(ErrorResponseException.class);
        when(ex.errorResponse()).thenReturn(errorResponse);
        when(minioClient.statObject(any(StatObjectArgs.class))).thenThrow(ex);

        assertThatThrownBy(() -> adapter.generatePresignedGetUrl(BUCKET, "detections/missing.jpg"))
                .isInstanceOf(MediaNotFoundException.class)
                .hasMessageContaining("detections/missing.jpg");

        verify(minioClient, never()).getPresignedObjectUrl(any(GetPresignedObjectUrlArgs.class));
    }

    @Test
    void generatePresignedGetUrlWhenHttp404ErrorResponseThrowsMediaNotFoundException() throws Exception {
        Response http404Response = new Response.Builder()
                .request(new Request.Builder().url("http://localhost:9000/captures/missing.jpg").build())
                .protocol(Protocol.HTTP_1_1)
                .code(404)
                .message("Not Found")
                .build();
        ErrorResponseException ex = mock(ErrorResponseException.class);
        when(ex.errorResponse()).thenReturn(null);
        when(ex.response()).thenReturn(http404Response);
        when(minioClient.statObject(any(StatObjectArgs.class))).thenThrow(ex);

        assertThatThrownBy(() -> adapter.generatePresignedGetUrl(BUCKET, "detections/missing-404.jpg"))
                .isInstanceOf(MediaNotFoundException.class)
                .hasMessageContaining("detections/missing-404.jpg");

        verify(minioClient, never()).getPresignedObjectUrl(any(GetPresignedObjectUrlArgs.class));
    }

    @Test
    void generatePresignedGetUrlWhenIoExceptionThrowsMediaStorageUnavailableException() throws Exception {
        when(minioClient.statObject(any(StatObjectArgs.class))).thenThrow(new IOException("Connection refused"));

        assertThatThrownBy(() -> adapter.generatePresignedGetUrl(BUCKET, "detections/img.jpg"))
                .isInstanceOf(MediaStorageUnavailableException.class)
                .hasMessageContaining("indisponible");

        verify(minioClient, never()).getPresignedObjectUrl(any(GetPresignedObjectUrlArgs.class));
    }
}
