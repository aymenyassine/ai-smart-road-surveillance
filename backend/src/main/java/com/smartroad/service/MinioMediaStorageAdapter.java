package com.smartroad.service;

import com.smartroad.config.SmartRoadMinioProperties;
import com.smartroad.exception.MediaNotFoundException;
import com.smartroad.exception.MediaStorageUnavailableException;
import io.minio.GetPresignedObjectUrlArgs;
import io.minio.MinioClient;
import io.minio.PutObjectArgs;
import io.minio.StatObjectArgs;
import io.minio.errors.ErrorResponseException;
import io.minio.http.Method;
import org.springframework.stereotype.Component;

import java.io.InputStream;
import java.time.Instant;
import java.util.Objects;
import java.util.concurrent.TimeUnit;

@Component
public class MinioMediaStorageAdapter implements MediaStoragePort {

    private static final long TIMEOUT_MILLIS = TimeUnit.SECONDS.toMillis(5);
    private static final int HTTP_NOT_FOUND = 404;
    private static final String CODE_NO_SUCH_KEY = "NoSuchKey";
    private static final String CODE_NO_SUCH_BUCKET = "NoSuchBucket";
    private static final String MSG_NOT_CONFIGURED = "Stockage médias MinIO non configuré";
    private static final String MSG_UNAVAILABLE = "Stockage médias MinIO indisponible";

    private final SmartRoadMinioProperties properties;
    private volatile MinioClient minioClient;

    public MinioMediaStorageAdapter(SmartRoadMinioProperties properties) {
        this.properties = Objects.requireNonNull(properties, "properties must not be null");
    }

    static MinioMediaStorageAdapter withClient(SmartRoadMinioProperties properties, MinioClient client) {
        Objects.requireNonNull(client, "client must not be null");
        MinioMediaStorageAdapter adapter = new MinioMediaStorageAdapter(properties);
        adapter.minioClient = client;
        return adapter;
    }

    @Override
    public PresignedUrlResult generatePresignedGetUrl(String bucket, String objectKey) {
        String normalizedKey = normalizeObjectKey(objectKey);
        String normalizedBucket = requireConfiguredBucket(bucket);
        MinioClient client = getOrCreateClient();
        verifyObjectExists(client, normalizedBucket, normalizedKey);
        return createPresignedGetUrl(client, normalizedBucket, normalizedKey);
    }

    @Override
    public String uploadObject(String bucket, String objectKey, InputStream data, long size, String contentType) {
        String normalizedKey = normalizeObjectKey(objectKey);
        String normalizedBucket = requireConfiguredBucket(bucket);
        MinioClient client = getOrCreateClient();
        try {
            PutObjectArgs args = PutObjectArgs.builder()
                    .bucket(normalizedBucket)
                    .object(normalizedKey)
                    .stream(data, size, -1)
                    .contentType(contentType)
                    .build();
            client.putObject(args);
            return normalizedKey;
        } catch (Exception ex) {
            throw new MediaStorageUnavailableException(MSG_UNAVAILABLE, ex);
        }
    }

    private String normalizeObjectKey(String objectKey) {
        if (objectKey == null || objectKey.isBlank()) {
            throw new MediaNotFoundException("Clé média absente");
        }
        String trimmed = objectKey.trim();
        int index = 0;
        while (index < trimmed.length() && trimmed.charAt(index) == '/') {
            index++;
        }
        String normalized = trimmed.substring(index);
        if (normalized.isBlank()) {
            throw new MediaNotFoundException("Clé média invalide");
        }
        return normalized;
    }

    private String requireConfiguredBucket(String bucket) {
        if (isBlank(bucket)
                || isBlank(properties.endpoint())
                || isBlank(properties.accessKey())
                || isBlank(properties.secretKey())) {
            throw new MediaStorageUnavailableException(MSG_NOT_CONFIGURED);
        }
        return bucket.trim();
    }

    private MinioClient getOrCreateClient() {
        MinioClient existing = this.minioClient;
        if (existing != null) {
            return existing;
        }
        synchronized (this) {
            if (this.minioClient == null) {
                MinioClient created = MinioClient.builder()
                        .endpoint(properties.endpoint().trim())
                        .credentials(properties.accessKey().trim(), properties.secretKey())
                        .build();
                created.setTimeout(TIMEOUT_MILLIS, TIMEOUT_MILLIS, TIMEOUT_MILLIS);
                this.minioClient = created;
            }
            return this.minioClient;
        }
    }

    private void verifyObjectExists(MinioClient client, String bucket, String objectKey) {
        try {
            client.statObject(
                    StatObjectArgs.builder()
                            .bucket(bucket)
                            .object(objectKey)
                            .build()
            );
        } catch (ErrorResponseException ex) {
            if (isNotFoundError(ex)) {
                throw new MediaNotFoundException("Média introuvable : " + objectKey);
            }
            throw new MediaStorageUnavailableException(MSG_UNAVAILABLE, ex);
        } catch (Exception ex) {
            throw new MediaStorageUnavailableException(MSG_UNAVAILABLE, ex);
        }
    }

    private PresignedUrlResult createPresignedGetUrl(MinioClient client, String bucket, String objectKey) {
        int expirySeconds = properties.presignedUrlExpirySeconds();
        Instant expiresAt = Instant.now().plusSeconds(expirySeconds);
        try {
            String url = client.getPresignedObjectUrl(
                    GetPresignedObjectUrlArgs.builder()
                            .method(Method.GET)
                            .bucket(bucket)
                            .object(objectKey)
                            .expiry(expirySeconds, TimeUnit.SECONDS)
                            .build()
            );
            return new PresignedUrlResult(url, expiresAt, objectKey);
        } catch (Exception ex) {
            throw new MediaStorageUnavailableException(MSG_UNAVAILABLE, ex);
        }
    }

    private static boolean isNotFoundError(ErrorResponseException ex) {
        if (ex.errorResponse() != null) {
            String code = ex.errorResponse().code();
            if (CODE_NO_SUCH_KEY.equals(code) || CODE_NO_SUCH_BUCKET.equals(code)) {
                return true;
            }
        }
        return ex.response() != null && ex.response().code() == HTTP_NOT_FOUND;
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
