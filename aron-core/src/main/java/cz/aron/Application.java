package cz.aron;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.annotation.EnableScheduling;

import cz.aron.monitoring.ManagementPortListener;

@SpringBootApplication
@EnableScheduling
@EnableAsync
public class Application {

	public static void main(String[] args) {
		SpringApplication application = new SpringApplication(Application.class);
		// here and not as a spring.factories listener: the test suite keeps Actuator on its server port
		application.addListeners(new ManagementPortListener());
		application.run(args);
	}

}
