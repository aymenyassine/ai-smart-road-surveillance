package com.smartroad.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Configuration;

@Configuration
@EnableConfigurationProperties(SmartRoadOcrProperties.class)
public class SmartRoadOcrConfig {
}
