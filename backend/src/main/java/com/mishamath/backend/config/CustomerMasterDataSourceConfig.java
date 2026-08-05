package com.mishamath.backend.config;

import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.jspecify.annotations.NonNull;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.jdbc.DataSourceProperties;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.orm.jpa.EntityManagerFactoryBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;

import javax.sql.DataSource;

/**
 * Customer Master database — owns login/signup identity (the `users` table).
 * Deliberately a separate database from the main app data, on the same
 * Postgres server for local dev.
 */
@Configuration
@EnableJpaRepositories(
    basePackages = "com.mishamath.backend.auth",
    entityManagerFactoryRef = "customerMasterEntityManagerFactory",
    transactionManagerRef = "customerMasterTransactionManager"
)
public class CustomerMasterDataSourceConfig {

    @Bean
    @ConfigurationProperties("app.datasource.customer-master")
    public DataSourceProperties customerMasterDataSourceProperties() {
        return new DataSourceProperties();
    }

    @Bean
    public DataSource customerMasterDataSource() {
        return customerMasterDataSourceProperties().initializeDataSourceBuilder().build();
    }

    @Bean(initMethod = "migrate")
    public Flyway customerMasterFlyway() {
        return Flyway.configure()
            .dataSource(customerMasterDataSource())
            .locations("classpath:db/migration/customer-master")
            .load();
    }

    @Bean
    public LocalContainerEntityManagerFactoryBean customerMasterEntityManagerFactory(
            EntityManagerFactoryBuilder builder,
            @Qualifier("customerMasterFlyway") Flyway flyway) {
        return builder
            .dataSource(customerMasterDataSource())
            .packages("com.mishamath.backend.auth")
            .persistenceUnit("customerMaster")
            .build();
    }

    @Bean
    public PlatformTransactionManager customerMasterTransactionManager(
            @Qualifier("customerMasterEntityManagerFactory") @NonNull EntityManagerFactory emf) {
        return new JpaTransactionManager(emf);
    }
}
