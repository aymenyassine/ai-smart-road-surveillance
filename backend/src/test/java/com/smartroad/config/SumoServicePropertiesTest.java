package com.smartroad.config;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SumoServicePropertiesTest {

    private static final String STRONG_TOKEN = "unit-test-sumo-service-token-please";

    @Test
    void acceptsLoopbackHttpAndRemoteHttpsWithStrongToken() {
        assertThat(new SumoServiceProperties("http://127.0.0.1:8090", STRONG_TOKEN).baseUrl())
                .isEqualTo("http://127.0.0.1:8090");
        assertThat(new SumoServiceProperties("https://sumo.internal.example:8090", STRONG_TOKEN).serviceToken())
                .isEqualTo(STRONG_TOKEN);
    }

    @Test
    void rejectsRemoteHttpAndUrlsWithCredentialsQueryOrFragment() {
        for (String url : new String[]{
                "http://sumo.internal.example:8090",
                "http://user:password@127.0.0.1:8090",
                "http://127.0.0.1:8090?token=leak",
                "http://127.0.0.1:8090#fragment",
                "ftp://127.0.0.1:8090",
                "relative/path",
        }) {
            assertThatThrownBy(() -> new SumoServiceProperties(url, STRONG_TOKEN))
                    .as("URL %s", url)
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("SUMO_SERVICE_URL");
        }
    }

    @Test
    void rejectsMissingShortAndPlaceholderTokens() {
        for (String token : new String[]{null, "short-token", "CHANGE_ME_012345678901234567890123"}) {
            assertThatThrownBy(() -> new SumoServiceProperties("http://127.0.0.1:8090", token))
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("SUMO_SERVICE_TOKEN");
        }
    }

    @Test
    void redactsTokenWhenPropertiesAreLogged() {
        SumoServiceProperties properties = new SumoServiceProperties("http://localhost:8090", STRONG_TOKEN);

        assertThat(properties.toString()).contains("<redacted>").doesNotContain(STRONG_TOKEN);
    }
}
