package com.smartroad.service;

import com.smartroad.domain.AlertStatus;
import com.smartroad.domain.AlertType;
import com.smartroad.dto.AlertListItemResponse;
import com.smartroad.event.AlertCreatedEvent;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.messaging.simp.SimpMessagingTemplate;

import java.time.Instant;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

@ExtendWith(MockitoExtension.class)
class AlertWebSocketPublisherTest {

    @Mock
    private SimpMessagingTemplate messagingTemplate;

    private AlertWebSocketPublisher publisher;

    @BeforeEach
    void setUp() {
        publisher = new AlertWebSocketPublisher(messagingTemplate);
    }

    @Test
    void onAlertCreatedBroadcastsAlertToTopicAlerts() {
        AlertListItemResponse alert = new AlertListItemResponse(
                501L,
                AlertType.VEHICLE_MATCH,
                AlertStatus.NEW,
                Instant.parse("2026-04-20T10:15:31Z"),
                101L,
                "48021|ب|6",
                "cam-casa-01",
                "Casablanca Nord",
                0.92,
                42L,
                null,
                null
        );

        publisher.onAlertCreated(new AlertCreatedEvent(alert));

        verify(messagingTemplate).convertAndSend("/topic/alerts", alert);
    }

    @Test
    void onAlertCreatedWithNullEventDoesNothing() {
        publisher.onAlertCreated(null);

        verifyNoInteractions(messagingTemplate);
    }
}
