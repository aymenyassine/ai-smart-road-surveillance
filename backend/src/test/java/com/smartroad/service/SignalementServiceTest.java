package com.smartroad.service;

import com.smartroad.domain.AuditAction;
import com.smartroad.domain.AuditLog;
import com.smartroad.domain.Signalement;
import com.smartroad.domain.SignalementStatus;
import com.smartroad.domain.Utilisateur;
import com.smartroad.dto.PageResponse;
import com.smartroad.dto.SignalementCreateRequest;
import com.smartroad.dto.SignalementResponse;
import com.smartroad.dto.SignalementUpdateRequest;
import com.smartroad.exception.ActiveSignalementAlreadyExistsException;
import com.smartroad.exception.SignalementAlreadyClosedException;
import com.smartroad.exception.SignalementNotFoundException;
import com.smartroad.mapper.SignalementMapper;
import com.smartroad.repository.AuditLogRepository;
import com.smartroad.repository.SignalementRepository;
import com.smartroad.security.SmartRoadRole;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.security.core.Authentication;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class SignalementServiceTest {

    private static final Instant CREATED_AT = Instant.parse("2026-04-21T09:00:00Z");
    private static final Instant CLOSED_AT = Instant.parse("2026-04-21T12:00:00Z");

    @Mock
    private SignalementRepository signalementRepository;

    @Mock
    private CurrentUserService currentUserService;

    @Mock
    private AuditLogRepository auditLogRepository;

    private SignalementService signalementService;

    @BeforeEach
    void setUp() {
        AuditLogService auditLogService = new AuditLogService(auditLogRepository);
        signalementService = new SignalementService(
                signalementRepository,
                new SignalementMapper(),
                new PlateNormalizer(),
                currentUserService,
                auditLogService
        );
    }

    @Test
    void createNormalizesPlateResolvesUserSavesAndRecordsAuditLog() {
        Utilisateur manager = buildUser(21L, "manager1", SmartRoadRole.REPORT_MANAGER);
        Authentication authentication = mock(Authentication.class);
        SignalementCreateRequest request = new SignalementCreateRequest(
                " 48021 | ب | 6 ",
                " Dacia ",
                " Logan ",
                " BLANC ",
                "   ",
                " Véhicule recherché ",
                " signalements/2026/Ref_01.jpg "
        );

        when(signalementRepository.existsByMatriculeAndStatut("48021|ب|6", SignalementStatus.ACTIF))
                .thenReturn(false);
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(manager);
        when(signalementRepository.save(any(Signalement.class))).thenAnswer(invocation -> {
            Signalement entity = invocation.getArgument(0);
            ReflectionTestUtils.setField(entity, "id", 77L);
            ReflectionTestUtils.setField(entity, "createdAt", CREATED_AT);
            return entity;
        });
        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));

        SignalementResponse response = signalementService.create(request, authentication);

        assertThat(response.id()).isEqualTo(77L);
        assertThat(response.matricule()).isEqualTo("48021|ب|6");
        assertThat(response.marque()).isEqualTo("Dacia");
        assertThat(response.modele()).isEqualTo("Logan");
        assertThat(response.couleur()).isEqualTo("BLANC");
        assertThat(response.categorie()).isNull();
        assertThat(response.motif()).isEqualTo("Véhicule recherché");
        assertThat(response.photoRefKey()).isEqualTo("signalements/2026/Ref_01.jpg");
        assertThat(response.statut()).isEqualTo(SignalementStatus.ACTIF);
        assertThat(response.createdBy()).isEqualTo(21L);
        assertThat(response.closedAt()).isNull();

        ArgumentCaptor<AuditLog> auditCaptor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(auditCaptor.capture());
        AuditLog recorded = auditCaptor.getValue();
        assertThat(recorded.getUserId()).isEqualTo(21L);
        assertThat(recorded.getAction()).isEqualTo(AuditAction.SIGNALEMENT_CREATED);
        assertThat(recorded.getCible()).isEqualTo("SIGNALEMENT:77");
        assertThat(recorded.getDetails()).contains("48021|ب|6");
    }

    @Test
    void createAccepts32CharNormalizedPlateAndRejectsOversizedOrBlankPlate() {
        Utilisateur manager = buildUser(21L, "manager1", SmartRoadRole.REPORT_MANAGER);
        Authentication authentication = mock(Authentication.class);
        String exact32 = "A".repeat(32);

        when(signalementRepository.existsByMatriculeAndStatut(exact32, SignalementStatus.ACTIF))
                .thenReturn(false);
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(manager);
        when(signalementRepository.save(any(Signalement.class))).thenAnswer(invocation -> {
            Signalement entity = invocation.getArgument(0);
            ReflectionTestUtils.setField(entity, "id", 88L);
            return entity;
        });
        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));

        SignalementCreateRequest valid32Request = new SignalementCreateRequest(
                "  " + exact32 + "  ", null, null, null, null, "Motif valide", null
        );
        SignalementResponse created = signalementService.create(valid32Request, authentication);
        assertThat(created.matricule()).isEqualTo(exact32);

        SignalementCreateRequest tooLongRequest = new SignalementCreateRequest(
                "A".repeat(33), null, null, null, null, "Motif valide", null
        );
        assertThatThrownBy(() -> signalementService.create(tooLongRequest, authentication))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("32");

        SignalementCreateRequest blankRequest = new SignalementCreateRequest(
                "\t  ", null, null, null, null, "Motif valide", null
        );
        assertThatThrownBy(() -> signalementService.create(blankRequest, authentication))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("matricule");
    }

    @Test
    void createThrowsWhenActiveSignalementExistsWithoutCallingUserOrAudit() {
        Authentication authentication = mock(Authentication.class);
        SignalementCreateRequest request = new SignalementCreateRequest(
                " 48021 | ب | 6 ", null, null, null, null, "Véhicule volé", null
        );
        when(signalementRepository.existsByMatriculeAndStatut("48021|ب|6", SignalementStatus.ACTIF))
                .thenReturn(true);

        assertThatThrownBy(() -> signalementService.create(request, authentication))
                .isInstanceOf(ActiveSignalementAlreadyExistsException.class)
                .satisfies(ex -> assertThat(((ActiveSignalementAlreadyExistsException) ex).getMatricule())
                        .isEqualTo("48021|ب|6"));

        verifyNoInteractions(currentUserService, auditLogRepository);
        verify(signalementRepository, never()).save(any(Signalement.class));
    }

    @Test
    void listSignalementsNormalizesFilterClampsPaginationAndSortsByCreatedAtDesc() {
        Signalement signalement = buildSignalement(10L, "48021|ب|6", SignalementStatus.ACTIF);
        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);

        when(signalementRepository.findAllFiltered(eq(SignalementStatus.ACTIF), eq("48021|ب|6"), pageableCaptor.capture()))
                .thenAnswer(invocation -> new PageImpl<>(List.of(signalement), invocation.getArgument(2), 1));

        PageResponse<SignalementResponse> response = signalementService.listSignalements(
                SignalementStatus.ACTIF,
                " 48021 | ب | 6 ",
                -5,
                250
        );

        Pageable usedPageable = pageableCaptor.getValue();
        assertThat(usedPageable.getPageNumber()).isEqualTo(0);
        assertThat(usedPageable.getPageSize()).isEqualTo(100);
        assertThat(usedPageable.getSort()).isEqualTo(Sort.by(Sort.Direction.DESC, "createdAt"));

        assertThat(response.page()).isEqualTo(0);
        assertThat(response.size()).isEqualTo(100);
        assertThat(response.totalElements()).isEqualTo(1);
        assertThat(response.content()).hasSize(1);
        assertThat(response.content().get(0).id()).isEqualTo(10L);
    }

    @Test
    void listSignalementsTreatsNullAndBlankMatriculeAsNullClampsMinSizeAndRejectsOversizedFilter() {
        ArgumentCaptor<Pageable> pageableCaptor = ArgumentCaptor.forClass(Pageable.class);

        when(signalementRepository.findAllFiltered(eq(null), eq(null), pageableCaptor.capture()))
                .thenAnswer(invocation -> Page.empty(invocation.getArgument(2)));

        PageResponse<SignalementResponse> blankResult = signalementService.listSignalements(null, "   ", 0, 0);
        assertThat(pageableCaptor.getValue().getPageSize()).isEqualTo(1);
        assertThat(blankResult.size()).isEqualTo(1);
        assertThat(blankResult.content()).isEmpty();

        PageResponse<SignalementResponse> nullResult = signalementService.listSignalements(null, null, 1, -10);
        assertThat(nullResult.page()).isEqualTo(1);
        assertThat(nullResult.size()).isEqualTo(1);

        assertThatThrownBy(() -> signalementService.listSignalements(null, "A".repeat(33), 0, 20))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("32");
    }

    @Test
    void getSignalementReturnsDtoOrThrowsNotFound() {
        Signalement signalement = buildSignalement(15L, "48021|ب|6", SignalementStatus.ACTIF);
        when(signalementRepository.findById(15L)).thenReturn(Optional.of(signalement));
        when(signalementRepository.findById(999L)).thenReturn(Optional.empty());

        SignalementResponse found = signalementService.getSignalement(15L);
        assertThat(found.id()).isEqualTo(15L);
        assertThat(found.matricule()).isEqualTo("48021|ب|6");

        assertThatThrownBy(() -> signalementService.getSignalement(999L))
                .isInstanceOf(SignalementNotFoundException.class)
                .hasMessageContaining("999");
    }

    @Test
    void updateThrowsNotFoundWhenMissing() {
        Authentication authentication = mock(Authentication.class);
        SignalementUpdateRequest request = new SignalementUpdateRequest(
                "48021|ب|6", "Dacia", "Logan", "BLANC", "VOITURE", "Motif", null
        );
        when(signalementRepository.findById(404L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> signalementService.update(404L, request, authentication))
                .isInstanceOf(SignalementNotFoundException.class)
                .hasMessageContaining("404");

        verifyNoInteractions(currentUserService, auditLogRepository);
    }

    @Test
    void updateThrowsAlreadyClosedBeforeCheckingActiveUniqueness() {
        Authentication authentication = mock(Authentication.class);
        Signalement closedSignalement = buildSignalement(50L, "48021|ب|6", SignalementStatus.CLOS);
        SignalementUpdateRequest request = new SignalementUpdateRequest(
                "48021|ب|6", "Dacia", "Logan", "BLANC", "VOITURE", "Tentative modif", null
        );
        when(signalementRepository.findById(50L)).thenReturn(Optional.of(closedSignalement));

        assertThatThrownBy(() -> signalementService.update(50L, request, authentication))
                .isInstanceOf(SignalementAlreadyClosedException.class)
                .satisfies(ex -> assertThat(((SignalementAlreadyClosedException) ex).getSignalementId()).isEqualTo(50L));

        verify(signalementRepository, never()).existsByMatriculeAndStatutAndIdNot(any(), any(), any());
        verifyNoInteractions(currentUserService, auditLogRepository);
    }

    @Test
    void updateThrowsActiveConflictWhenAnotherActiveIdHasSameMatricule() {
        Authentication authentication = mock(Authentication.class);
        Signalement activeSignalement = buildSignalement(51L, "11111|أ|1", SignalementStatus.ACTIF);
        SignalementUpdateRequest request = new SignalementUpdateRequest(
                " 48021 | ب | 6 ", "Dacia", "Logan", "BLANC", "VOITURE", "Changement plaque", null
        );
        when(signalementRepository.findById(51L)).thenReturn(Optional.of(activeSignalement));
        when(signalementRepository.existsByMatriculeAndStatutAndIdNot("48021|ب|6", SignalementStatus.ACTIF, 51L))
                .thenReturn(true);

        assertThatThrownBy(() -> signalementService.update(51L, request, authentication))
                .isInstanceOf(ActiveSignalementAlreadyExistsException.class)
                .satisfies(ex -> assertThat(((ActiveSignalementAlreadyExistsException) ex).getMatricule())
                        .isEqualTo("48021|ب|6"));

        verifyNoInteractions(currentUserService, auditLogRepository);
        verify(signalementRepository, never()).save(any(Signalement.class));
    }

    @Test
    void updateSucceedsForSameIdAndRecordsUpdatedAuditLog() {
        Utilisateur admin = buildUser(30L, "admin1", SmartRoadRole.ADMIN);
        Authentication authentication = mock(Authentication.class);
        Signalement activeSignalement = buildSignalement(52L, "48021|ب|6", SignalementStatus.ACTIF);
        SignalementUpdateRequest request = new SignalementUpdateRequest(
                " 48021 | ب | 6 ",
                "Renault",
                "Megane",
                "NOIR",
                "VOITURE",
                "Mise à jour signalement",
                "signalements/updated.jpg"
        );

        when(signalementRepository.findById(52L)).thenReturn(Optional.of(activeSignalement));
        when(signalementRepository.existsByMatriculeAndStatutAndIdNot("48021|ب|6", SignalementStatus.ACTIF, 52L))
                .thenReturn(false);
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(admin);
        when(signalementRepository.save(any(Signalement.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));

        SignalementResponse updated = signalementService.update(52L, request, authentication);

        assertThat(updated.id()).isEqualTo(52L);
        assertThat(updated.matricule()).isEqualTo("48021|ب|6");
        assertThat(updated.marque()).isEqualTo("Renault");
        assertThat(updated.modele()).isEqualTo("Megane");
        assertThat(updated.couleur()).isEqualTo("NOIR");
        assertThat(updated.motif()).isEqualTo("Mise à jour signalement");
        assertThat(updated.statut()).isEqualTo(SignalementStatus.ACTIF);

        ArgumentCaptor<AuditLog> auditCaptor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(auditCaptor.capture());
        AuditLog recorded = auditCaptor.getValue();
        assertThat(recorded.getUserId()).isEqualTo(30L);
        assertThat(recorded.getAction()).isEqualTo(AuditAction.SIGNALEMENT_UPDATED);
        assertThat(recorded.getCible()).isEqualTo("SIGNALEMENT:52");
        assertThat(recorded.getDetails()).contains("48021|ب|6");
    }

    @Test
    void closeThrowsNotFoundWhenMissing() {
        Authentication authentication = mock(Authentication.class);
        when(signalementRepository.findById(700L)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> signalementService.close(700L, authentication))
                .isInstanceOf(SignalementNotFoundException.class)
                .hasMessageContaining("700");

        verifyNoInteractions(currentUserService, auditLogRepository);
    }

    @Test
    void closeThrowsAlreadyClosedWithoutAuditLog() {
        Authentication authentication = mock(Authentication.class);
        Signalement closedSignalement = buildSignalement(701L, "48021|ب|6", SignalementStatus.CLOS);
        when(signalementRepository.findById(701L)).thenReturn(Optional.of(closedSignalement));

        assertThatThrownBy(() -> signalementService.close(701L, authentication))
                .isInstanceOf(SignalementAlreadyClosedException.class)
                .satisfies(ex -> assertThat(((SignalementAlreadyClosedException) ex).getSignalementId()).isEqualTo(701L));

        verifyNoInteractions(currentUserService, auditLogRepository);
        verify(signalementRepository, never()).save(any(Signalement.class));
    }

    @Test
    void closeTransitionsActiveSignalementToClosAndRecordsAuditLog() {
        Utilisateur manager = buildUser(21L, "manager1", SmartRoadRole.REPORT_MANAGER);
        Authentication authentication = mock(Authentication.class);
        Signalement activeSignalement = buildSignalement(702L, "48021|ب|6", SignalementStatus.ACTIF);

        when(signalementRepository.findById(702L)).thenReturn(Optional.of(activeSignalement));
        when(currentUserService.resolveOrCreate(authentication)).thenReturn(manager);
        when(signalementRepository.save(any(Signalement.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(auditLogRepository.save(any(AuditLog.class))).thenAnswer(invocation -> invocation.getArgument(0));

        SignalementResponse closed = signalementService.close(702L, authentication);

        assertThat(closed.id()).isEqualTo(702L);
        assertThat(closed.statut()).isEqualTo(SignalementStatus.CLOS);
        assertThat(closed.closedAt()).isNotNull();

        ArgumentCaptor<AuditLog> auditCaptor = ArgumentCaptor.forClass(AuditLog.class);
        verify(auditLogRepository).save(auditCaptor.capture());
        AuditLog recorded = auditCaptor.getValue();
        assertThat(recorded.getUserId()).isEqualTo(21L);
        assertThat(recorded.getAction()).isEqualTo(AuditAction.SIGNALEMENT_CLOSED);
        assertThat(recorded.getCible()).isEqualTo("SIGNALEMENT:702");
        assertThat(recorded.getDetails()).contains("48021|ب|6");
    }

    private Signalement buildSignalement(Long id, String matricule, SignalementStatus status) {
        Signalement signalement = new Signalement(
                matricule,
                "Dacia",
                "Logan",
                "BLANC",
                "VOITURE",
                "Véhicule volé",
                "signalements/ref.jpg",
                21L
        );
        ReflectionTestUtils.setField(signalement, "id", id);
        ReflectionTestUtils.setField(signalement, "createdAt", CREATED_AT);
        if (status == SignalementStatus.CLOS) {
            signalement.close(CLOSED_AT);
        }
        return signalement;
    }

    private Utilisateur buildUser(Long id, String login, SmartRoadRole role) {
        Utilisateur user = new Utilisateur(login, "keycloak-managed", "Alami", "Nadia", role);
        ReflectionTestUtils.setField(user, "id", id);
        return user;
    }
}
