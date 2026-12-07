package com.smartroad.config;

import com.smartroad.security.KeycloakJwtAuthenticationConverter;
import com.smartroad.security.SmartRoadSecurityProperties;
import com.smartroad.security.WebSocketJwtChannelInterceptor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.util.Assert;
import org.springframework.web.socket.config.annotation.EnableWebSocketMessageBroker;
import org.springframework.web.socket.config.annotation.StompEndpointRegistry;
import org.springframework.web.socket.config.annotation.WebSocketMessageBrokerConfigurer;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {

    private final SmartRoadSecurityProperties securityProperties;
    private final JwtDecoder jwtDecoder;
    private final KeycloakJwtAuthenticationConverter jwtAuthenticationConverter;

    public WebSocketConfig(
            SmartRoadSecurityProperties securityProperties,
            JwtDecoder jwtDecoder,
            KeycloakJwtAuthenticationConverter jwtAuthenticationConverter
    ) {
        this.securityProperties = securityProperties;
        this.jwtDecoder = jwtDecoder;
        this.jwtAuthenticationConverter = jwtAuthenticationConverter;
    }

    @Bean
    public WebSocketJwtChannelInterceptor webSocketJwtChannelInterceptor() {
        return new WebSocketJwtChannelInterceptor(jwtDecoder, jwtAuthenticationConverter);
    }

    @Override
    public void registerStompEndpoints(StompEndpointRegistry registry) {
        Assert.notEmpty(securityProperties.allowedOrigins(), "smartroad.security.allowed-origins must be configured");
        registry.addEndpoint("/ws")
                .setAllowedOrigins(securityProperties.allowedOrigins().toArray(String[]::new));
    }

    @Override
    public void configureMessageBroker(MessageBrokerRegistry registry) {
        registry.enableSimpleBroker("/topic");
        registry.setApplicationDestinationPrefixes("/app");
    }

    @Override
    public void configureClientInboundChannel(ChannelRegistration registration) {
        registration.interceptors(webSocketJwtChannelInterceptor());
    }
}
