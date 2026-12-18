package cz.aron.monitoring;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Set;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.mock.env.MockEnvironment;

/**
 * Where the management (Actuator) server listens: a port of its own, never the
 * portal's or the SOAP one, on the loopback interface unless configured otherwise.
 */
class ManagementPortListenerTest {

	/** Every port is free except the listed ones. */
	private static ManagementPortListener.PortCheck taken(Integer... ports) {
		Set<Integer> busy = Set.of(ports);
		return (address, port) -> !busy.contains(port);
	}

	private static MockEnvironment resolve(MockEnvironment env, ManagementPortListener.PortCheck portCheck) {
		ManagementPortListener.resolve(env, portCheck);
		return env;
	}

	@Test
	void unsetPortIsTheOneAfterTheServerPortOnLoopback() {
		var env = resolve(new MockEnvironment(), taken());

		assertThat(env.getProperty("management.server.port", Integer.class)).isEqualTo(8081);
		assertThat(env.getProperty("management.server.address")).isEqualTo("127.0.0.1");
	}

	@Test
	void unsetPortFollowsAConfiguredServerPort() {
		var env = resolve(new MockEnvironment().withProperty("server.port", "9000"), taken());

		assertThat(env.getProperty("management.server.port", Integer.class)).isEqualTo(9001);
	}

	@Test
	void unsetPortSkipsATakenOne() {
		var env = resolve(new MockEnvironment(), taken(8081, 8082));

		assertThat(env.getProperty("management.server.port", Integer.class)).isEqualTo(8083);
	}

	@Test
	void unsetPortSkipsTheSoapPortThoughItLooksFree() {
		// the SOAP connector binds later in the startup, so the check would find its port free
		var env = resolve(new MockEnvironment().withProperty("soap.port", "8081"), taken());

		assertThat(env.getProperty("management.server.port", Integer.class)).isEqualTo(8082);
	}

	@Test
	void randomServerPortGetsARandomManagementPort() {
		var env = resolve(new MockEnvironment().withProperty("server.port", "0"), taken());

		assertThat(env.getProperty("management.server.port", Integer.class)).isZero();
	}

	@Test
	void configuredPortAndAddressAreKept() {
		var env = resolve(new MockEnvironment()
				.withProperty("management.server.port", "9090")
				.withProperty("management.server.address", "10.0.0.5"), taken());

		assertThat(env.getProperty("management.server.port", Integer.class)).isEqualTo(9090);
		assertThat(env.getProperty("management.server.address")).isEqualTo("10.0.0.5");
	}

	@Test
	void minusOneSwitchesTheEndpointsOffAndSetsNothingElse() {
		var env = resolve(new MockEnvironment().withProperty("management.server.port", "-1"), taken());

		assertThat(env.getProperty("management.server.port", Integer.class)).isEqualTo(-1);
		// an address with no management server of its own would stop Spring's startup
		assertThat(env.getProperty("management.server.address")).isNull();
	}

	static Stream<Arguments> startupFailures() {
		return Stream.of(
				Arguments.of("configured port equals the server port",
						new MockEnvironment().withProperty("management.server.port", "8080"), taken(),
						"equals server.port"),
				Arguments.of("configured port equals the SOAP port",
						new MockEnvironment().withProperty("management.server.port", "9081")
								.withProperty("soap.port", "9081"), taken(),
						"equals soap.port"),
				Arguments.of("configured port is taken",
						new MockEnvironment().withProperty("management.server.port", "9090"), taken(9090),
						"already in use"),
				Arguments.of("no free port in the range",
						new MockEnvironment(), taken(8081, 8082, 8083, 8084, 8085, 8086, 8087, 8088, 8089, 8090),
						"No free port"));
	}

	@ParameterizedTest(name = "{0}")
	@MethodSource("startupFailures")
	void failsTheStartup(String description, MockEnvironment env, ManagementPortListener.PortCheck portCheck,
			String message) {
		assertThatThrownBy(() -> ManagementPortListener.resolve(env, portCheck))
				.isInstanceOf(IllegalStateException.class)
				.hasMessageContaining(message);
	}

}
