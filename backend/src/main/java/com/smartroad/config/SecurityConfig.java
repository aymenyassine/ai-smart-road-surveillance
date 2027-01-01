package com.smartroad.config;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.smartroad.security.AudienceValidator;
import com.smartroad.security.KeycloakJwtAuthenticationConverter;
import com.smartroad.security.SmartRoadRole;
import com.smartroad.security.SmartRoadSecurityProperties;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.util.Assert;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

import java.util.List;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@EnableConfigurationProperties({SmartRoadSecurityProperties.class, SumoServiceProperties.class, KeycloakAdminProperties.class})
public class SecurityConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    public JwtDecoder jwtDecoder(SmartRoadSecurityProperties properties) {
        Assert.hasText(properties.issuerUri(), "smartroad.security.issuer-uri must be configured");
        Assert.hasText(properties.jwkSetUri(), "smartroad.security.jwk-set-uri must be configured");
        Assert.hasText(properties.expectedAudience(), "smartroad.security.expected-audience must be configured");

        NimbusJwtDecoder decoder = NimbusJwtDecoder.withJwkSetUri(properties.jwkSetUri()).build();
        OAuth2TokenValidator<Jwt> validator = new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefaultWithIssuer(properties.issuerUri()),
                new AudienceValidator(properties.expectedAudience())
        );
        decoder.setJwtValidator(validator);
        return decoder;
    }

    @Bean
    public KeycloakJwtAuthenticationConverter keycloakJwtAuthenticationConverter(ObjectMapper objectMapper) {
        return new KeycloakJwtAuthenticationConverter(objectMapper);
    }

    @Bean
    public CorsConfigurationSource corsConfigurationSource(SmartRoadSecurityProperties properties) {
        Assert.notEmpty(properties.allowedOrigins(), "smartroad.security.allowed-origins must be configured");
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(properties.allowedOrigins());
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept"));
        config.setAllowCredentials(true);

        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        source.registerCorsConfiguration("/**", config);
        return source;
    }

    @Bean
    public SecurityFilterChain securityFilterChain(
            HttpSecurity http,
            KeycloakJwtAuthenticationConverter jwtAuthenticationConverter
    ) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .cors(Customizer.withDefaults())
            .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/api/v1/health", "/actuator/health", "/ws/**").permitAll()
                .requestMatchers("/api/v1/internal/**").hasRole(SmartRoadRole.DETECTION_WRITE.name())
                .requestMatchers("/api/v1/alerts/**").hasAnyRole(SmartRoadRole.OPERATOR.name(), SmartRoadRole.ADMIN.name())
                .requestMatchers("/api/v1/admin/**").hasRole(SmartRoadRole.ADMIN.name())
                .requestMatchers("/api/v1/locations/**").hasRole(SmartRoadRole.ADMIN.name())
                .requestMatchers(HttpMethod.GET, "/api/v1/simulation/vehicles")
                    .hasAnyRole(SmartRoadRole.ADMIN.name(), SmartRoadRole.OPERATOR.name())
                .requestMatchers("/api/v1/simulation/**").hasRole(SmartRoadRole.ADMIN.name())
                .requestMatchers(HttpMethod.GET, "/api/v1/signalements/**")
                    .hasAnyRole(SmartRoadRole.REPORT_MANAGER.name(), SmartRoadRole.ADMIN.name(), SmartRoadRole.OPERATOR.name())
                .requestMatchers("/api/v1/signalements/**")
                    .hasAnyRole(SmartRoadRole.REPORT_MANAGER.name(), SmartRoadRole.ADMIN.name())
                .requestMatchers(HttpMethod.GET, "/api/v1/cameras/**")
                    .hasAnyRole(SmartRoadRole.OPERATOR.name(), SmartRoadRole.REPORT_MANAGER.name(), SmartRoadRole.ADMIN.name())
                .requestMatchers("/api/v1/cameras/**")
                    .hasRole(SmartRoadRole.ADMIN.name())
                .requestMatchers(HttpMethod.GET, "/api/v1/detections/*/capture-url")
                    .hasAnyRole(SmartRoadRole.OPERATOR.name(), SmartRoadRole.ADMIN.name())
                .requestMatchers(HttpMethod.GET, "/api/v1/detections")
                    .hasAnyRole(SmartRoadRole.OPERATOR.name(), SmartRoadRole.REPORT_MANAGER.name(), SmartRoadRole.ADMIN.name())
                .requestMatchers("/api/v1/detections/**")
                    .hasRole(SmartRoadRole.ADMIN.name())
                .requestMatchers(HttpMethod.GET, "/api/v1/stats/**")
                    .hasAnyRole(SmartRoadRole.OPERATOR.name(), SmartRoadRole.REPORT_MANAGER.name(), SmartRoadRole.ADMIN.name())
                .requestMatchers("/api/v1/stats/**")
                    .hasRole(SmartRoadRole.ADMIN.name())
                .anyRequest().authenticated()
            )
            .oauth2ResourceServer(oauth2 -> oauth2
                .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter))
            );
        return http.build();
    }
}
