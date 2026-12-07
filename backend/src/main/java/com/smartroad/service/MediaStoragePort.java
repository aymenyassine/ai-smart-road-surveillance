package com.smartroad.service;

public interface MediaStoragePort {

    PresignedUrlResult generatePresignedGetUrl(String bucket, String objectKey);
}
