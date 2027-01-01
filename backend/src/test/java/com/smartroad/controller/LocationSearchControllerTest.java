package com.smartroad.controller;

import com.smartroad.config.SecurityConfig;
import com.smartroad.dto.LocationSearchResult;
import com.smartroad.service.LocationSearchService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(LocationSearchController.class)
@Import(SecurityConfig.class)
@TestPropertySource(properties = {
        "smartroad.security.issuer-uri=http://localhost:8180/realms/smartroad",
        "smartroad.security.jwk-set-uri=http://localhost:8180/realms/smartroad/protocol/openid-connect/certs",
        "smartroad.security.expected-audience=smartroad-api",
        "smartroad.security.allowed-origins=http://localhost:5173"
})
class LocationSearchControllerTest {
    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private JwtDecoder jwtDecoder;

    @MockitoBean
    private LocationSearchService locationSearchService;

    @Test
    void requiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/v1/locations/search").param("q", "Casablanca"))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(locationSearchService);
    }

    @Test
    void rejectsOperator() throws Exception {
        mockMvc.perform(get("/api/v1/locations/search").param("q", "Casablanca")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_OPERATOR"))))
                .andExpect(status().isForbidden());
        verifyNoInteractions(locationSearchService);
    }

    @Test
    void returnsResultsToAdmin() throws Exception {
        when(locationSearchService.search("Casablanca"))
                .thenReturn(List.of(new LocationSearchResult("Casablanca, Maroc", 33.5731, -7.5898)));
        mockMvc.perform(get("/api/v1/locations/search").param("q", "Casablanca")
                        .with(jwt().authorities(new SimpleGrantedAuthority("ROLE_ADMIN"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].label").value("Casablanca, Maroc"))
                .andExpect(jsonPath("$[0].latitude").value(33.5731))
                .andExpect(jsonPath("$[0].longitude").value(-7.5898));
    }
}
