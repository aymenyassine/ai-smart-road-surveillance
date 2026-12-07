package com.smartroad.security;

import com.smartroad.service.AlertWebSocketPublisher;
import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtException;

import java.util.EnumSet;
import java.util.Optional;
import java.util.Set;

public class WebSocketJwtChannelInterceptor implements ChannelInterceptor {

    private static final String AUTHORIZATION_HEADER = "Authorization";
    private static final String AUTHORIZATION_HEADER_LOWER = "authorization";
    private static final String BEARER_PREFIX = "Bearer ";
    private static final String TOPIC_PREFIX = "/topic";
    private static final Set<SmartRoadRole> ALERT_SUBSCRIBER_ROLES =
            EnumSet.of(SmartRoadRole.OPERATOR, SmartRoadRole.ADMIN);

    private final JwtDecoder jwtDecoder;
    private final KeycloakJwtAuthenticationConverter jwtAuthenticationConverter;

    public WebSocketJwtChannelInterceptor(
            JwtDecoder jwtDecoder,
            KeycloakJwtAuthenticationConverter jwtAuthenticationConverter
    ) {
        this.jwtDecoder = jwtDecoder;
        this.jwtAuthenticationConverter = jwtAuthenticationConverter;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);
        if (accessor == null || accessor.getCommand() == null) {
            return message;
        }

        StompCommand command = accessor.getCommand();
        if (command == StompCommand.CONNECT) {
            authenticateConnect(accessor);
        } else if (command == StompCommand.SUBSCRIBE) {
            authorizeSubscribe(accessor);
        } else if (command == StompCommand.SEND) {
            authorizeSend(accessor);
        }
        return message;
    }

    private void authenticateConnect(StompHeaderAccessor accessor) {
        String token = extractBearerToken(accessor);
        Jwt jwt = decodeJwt(token);
        AbstractAuthenticationToken authentication = jwtAuthenticationConverter.convert(jwt);
        if (authentication == null) {
            throw new AccessDeniedException("Authentification JWT invalide");
        }
        accessor.setUser(authentication);
    }

    private String extractBearerToken(StompHeaderAccessor accessor) {
        String header = accessor.getFirstNativeHeader(AUTHORIZATION_HEADER);
        if (header == null) {
            header = accessor.getFirstNativeHeader(AUTHORIZATION_HEADER_LOWER);
        }
        if (header == null || !header.startsWith(BEARER_PREFIX)) {
            throw new AccessDeniedException("En-tête Authorization Bearer requis");
        }
        String token = header.substring(BEARER_PREFIX.length()).trim();
        if (token.isEmpty()) {
            throw new AccessDeniedException("Jeton JWT manquant");
        }
        return token;
    }

    private Jwt decodeJwt(String token) {
        try {
            return jwtDecoder.decode(token);
        } catch (JwtException ex) {
            throw new AccessDeniedException("Jeton JWT invalide", ex);
        }
    }

    private void authorizeSubscribe(StompHeaderAccessor accessor) {
        Authentication authentication = requireAuthenticatedUser(accessor);
        String destination = accessor.getDestination();
        if (!AlertWebSocketPublisher.ALERTS_TOPIC.equals(destination)) {
            throw new AccessDeniedException("Destination STOMP non autorisée");
        }
        if (!hasAlertSubscriberRole(authentication)) {
            throw new AccessDeniedException("Rôle insuffisant pour s'abonner aux alertes");
        }
    }

    private void authorizeSend(StompHeaderAccessor accessor) {
        requireAuthenticatedUser(accessor);
        String destination = accessor.getDestination();
        if (destination != null && (destination.equals(TOPIC_PREFIX) || destination.startsWith(TOPIC_PREFIX + "/"))) {
            throw new AccessDeniedException("Publication directe sur /topic interdite");
        }
    }

    private Authentication requireAuthenticatedUser(StompHeaderAccessor accessor) {
        if (accessor.getUser() instanceof Authentication authentication && authentication.isAuthenticated()) {
            return authentication;
        }
        throw new AccessDeniedException("Utilisateur WebSocket non authentifié");
    }

    private boolean hasAlertSubscriberRole(Authentication authentication) {
        for (GrantedAuthority authority : authentication.getAuthorities()) {
            Optional<SmartRoadRole> role = SmartRoadRole.fromAuthority(authority.getAuthority());
            if (role.isPresent() && ALERT_SUBSCRIBER_ROLES.contains(role.get())) {
                return true;
            }
        }
        return false;
    }
}
