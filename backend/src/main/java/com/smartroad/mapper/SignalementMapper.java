package com.smartroad.mapper;

import com.smartroad.domain.Signalement;
import com.smartroad.dto.SignalementResponse;
import org.springframework.stereotype.Component;

import java.util.Objects;

@Component
public class SignalementMapper {

    public SignalementResponse toResponse(Signalement signalement) {
        Objects.requireNonNull(signalement, "signalement must not be null");
        return new SignalementResponse(
                signalement.getId(),
                signalement.getMatricule(),
                signalement.getMarque(),
                signalement.getModele(),
                signalement.getCouleur(),
                signalement.getCategorie(),
                signalement.getMotif(),
                signalement.getStatut(),
                signalement.getPhotoRefKey(),
                signalement.getCreatedBy(),
                signalement.getCreatedAt(),
                signalement.getClosedAt()
        );
    }
}
