package com.smartroad.dto;

import com.smartroad.security.SmartRoadRole;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record AdminUserCreateRequest(
        @NotBlank(message = "Le login est obligatoire")
        @Size(min = 3, max = 64, message = "Le login doit contenir entre 3 et 64 caractères")
        @Pattern(
                regexp = "^[a-zA-Z0-9._-]+$",
                message = "Le login ne peut contenir que des lettres, chiffres, '.', '_' ou '-'"
        )
        String login,

        @NotBlank(message = "Le nom est obligatoire")
        @Size(max = 80, message = "Le nom ne doit pas dépasser 80 caractères")
        String nom,

        @NotBlank(message = "Le prénom est obligatoire")
        @Size(max = 80, message = "Le prénom ne doit pas dépasser 80 caractères")
        String prenom,

        @Email(message = "L'adresse email est invalide")
        @Size(max = 160, message = "L'adresse email ne doit pas dépasser 160 caractères")
        String email,

        @NotBlank(message = "Le mot de passe est obligatoire")
        @Size(min = 8, max = 128, message = "Le mot de passe doit contenir entre 8 et 128 caractères")
        String password,

        @NotNull(message = "Le rôle est obligatoire")
        SmartRoadRole role,

        boolean temporaryPassword
) {
}
