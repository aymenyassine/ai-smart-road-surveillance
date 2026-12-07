package com.smartroad.security;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.MessageBuilder;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

import java.time.Instant;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class WebSocketJwtChannelInterceptorTest {

    @Mock
    private JwtDecoder jwtDecoder;

    @Mock
    private MessageChannel messageChannel;

    private KeycloakJwtAuthenticationConverter authenticationConverter;
    private WebSocketJwtChannelInterceptor interceptor;

    @BeforeEach
    void setUp() {
        authenticationConverter = new KeycloakJwtAuthenticationConverter(new ObjectMapper());
        interceptor = new WebSocketJwtChannelInterceptor(jwtDecoder, authenticationConverter);
    }

    @Test
    void connectWithoutAuthorizationHeaderThrowsAccessDenied() {
        Message<?> connectMessage = buildStompMessage(StompCommand.CONNECT, null, null, null);

        assertThatThrownBy(() -> interceptor.preSend(connectMessage, messageChannel))
                .isInstanceOf(AccessDeniedException.class);

        verifyNoInteractions(jwtDecoder);
    }

    @Test
    void connectWithInvalidJwtThrowsAccessDenied() {
        when(jwtDecoder.decode("bad-token")).thenThrow(new JwtException("Invalid signature"));
        Message<?> connectMessage = buildStompMessage(StompCommand.CONNECT, "Bearer bad-token", null, null);

        assertThatThrownBy(() -> interceptor.preSend(connectMessage, messageChannel))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void connectWithValidJwtSetsAuthenticatedUserOnAccessor() {
        Jwt jwt = buildJwt("valid-token", "operator1", SmartRoadRole.OPERATOR);
        when(jwtDecoder.decode("valid-token")).thenReturn(jwt);
        Message<?> connectMessage = buildStompMessage(StompCommand.CONNECT, "Bearer valid-token", null, null);

        Message<?> result = interceptor.preSend(connectMessage, messageChannel);

        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(result, StompHeaderAccessor.class);
        assertThat(accessor).isNotNull();
        assertThat(accessor.getUser()).isInstanceOf(Authentication.class);
        Authentication auth = (Authentication) accessor.getUser();
        assertThat(auth.isAuthenticated()).isTrue();
        assertThat(auth.getName()).isEqualTo("operator1");
        assertThat(auth.getAuthorities())
                .extracting("authority")
                .containsExactly(SmartRoadRole.OPERATOR.authority());
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"OPERATOR", "ADMIN"})
    void subscribeToTopicAlertsWithOperatorOrAdminSucceeds(SmartRoadRole role) {
        Authentication user = buildAuthentication(role);
        Message<?> subscribeMessage = buildStompMessage(StompCommand.SUBSCRIBE, null, "/topic/alerts", user);

        Message<?> result = interceptor.preSend(subscribeMessage, messageChannel);

        assertThat(result).isSameAs(subscribeMessage);
    }

    @ParameterizedTest
    @EnumSource(value = SmartRoadRole.class, names = {"REPORT_MANAGER", "DETECTION_WRITE"})
    void subscribeToTopicAlertsWithUnauthorizedRoleThrowsAccessDenied(SmartRoadRole role) {
        Authentication user = buildAuthentication(role);
        Message<?> subscribeMessage = buildStompMessage(StompCommand.SUBSCRIBE, null, "/topic/alerts", user);

        assertThatThrownBy(() -> interceptor.preSend(subscribeMessage, messageChannel))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void subscribeToOtherTopicThrowsAccessDenied() {
        Authentication user = buildAuthentication(SmartRoadRole.ADMIN);
        Message<?> subscribeMessage = buildStompMessage(StompCommand.SUBSCRIBE, null, "/topic/other", user);

        assertThatThrownBy(() -> interceptor.preSend(subscribeMessage, messageChannel))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void sendToTopicAlertsThrowsAccessDenied() {
        Authentication user = buildAuthentication(SmartRoadRole.ADMIN);
        Message<?> sendMessage = buildStompMessage(StompCommand.SEND, null, "/topic/alerts", user);

        assertThatThrownBy(() -> interceptor.preSend(sendMessage, messageChannel))
                .isInstanceOf(AccessDeniedException.class);
    }

    private Message<?> buildStompMessage(
            StompCommand command,
            String authorizationHeader,
            String destination,
            Authentication user
    ) {
        StompHeaderAccessor accessor = StompHeaderAccessor.create(command);
        accessor.setLeaveMutable(true);
        if (authorizationHeader != null) {
            accessor.addNativeHeader("Authorization", authorizationHeader);
        }
        if (destination != null) {
            accessor.setDestination(destination);
        }
        if (user != null) {
            accessor.setUser(user);
        }
        return MessageBuilder.createMessage(new byte[0], accessor.getMessageHeaders());
    }

    private Authentication buildAuthentication(SmartRoadRole role) {
        Jwt jwt = buildJwt(role.name().toLowerCase() + "-token", role.name().toLowerCase() + "1", role);
        AbstractAuthenticationToken auth = authenticationConverter.convert(jwt);
        assertThat(auth).isNotNull();
        return auth;
    }

    private Jwt buildJwt(String token, String username, SmartRoadRole role) {
        Instant now = Instant.now();
        return Jwt.withTokenValue(token)
                .header("alg", "RS256")
                .subject("sub-" + username)
                .issuer("http://localhost:8180/realms/smartroad")
                .audience(List.of("smartroad-api"))
                .issuedAt(now.minusSeconds(10))
                .expiresAt(now.plusSeconds(300))
                .claim("preferred_username", username)
                .claim("realm_access", Map.of("roles", List.of(role.name())))
                .build();
    }
}
