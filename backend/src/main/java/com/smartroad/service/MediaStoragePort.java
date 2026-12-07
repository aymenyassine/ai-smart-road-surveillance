package com.smartroad.service;

import java.io.InputStream;

public interface MediaStoragePort {

    PresignedUrlResult generatePresignedGetUrl(String bucket, String objectKey);

    String uploadObject(String bucket, String objectKey, InputStream data, long size, String contentType);
}
