package com.mishamath.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration;

// Single-datasource autoconfiguration is excluded on purpose: this app talks to two
// separate databases (main app DB + Customer Master DB), wired manually in
// config/MainDataSourceConfig and config/CustomerMasterDataSourceConfig.
//
// Flyway is likewise driven by hand (a Flyway bean per datasource), so its
// autoconfiguration is disabled via spring.flyway.enabled=false in application.yml —
// Spring Boot 4 moved FlywayAutoConfiguration into a separate spring-boot-flyway module
// this project doesn't depend on, so there is no class here to name in exclude anyway.
@SpringBootApplication(exclude = {
    DataSourceAutoConfiguration.class,
    HibernateJpaAutoConfiguration.class
})
public class BackendApplication {
    public static void main(String[] args) {
        SpringApplication.run(BackendApplication.class, args);
    }
}
