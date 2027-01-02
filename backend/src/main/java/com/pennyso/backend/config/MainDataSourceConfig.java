package com.pennyso.backend.config;

import jakarta.persistence.EntityManagerFactory;
import org.flywaydb.core.Flyway;
import org.jspecify.annotations.NonNull;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.jdbc.autoconfigure.DataSourceProperties;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.jpa.EntityManagerFactoryBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.orm.jpa.JpaTransactionManager;
import org.springframework.orm.jpa.LocalContainerEntityManagerFactoryBean;
import org.springframework.transaction.PlatformTransactionManager;

import javax.sql.DataSource;

/**
 * The main application database (transactions, and anything else the app itself owns).
 * This is the @Primary datasource — everything not explicitly wired to
 * CustomerMasterDataSourceConfig uses this one.
 */
@Configuration
@EnableJpaRepositories(
    basePackages = {"com.pennyso.backend.transaction", "com.pennyso.backend.account", "com.pennyso.backend.bill", "com.pennyso.backend.budget", "com.pennyso.backend.tenant"},
    entityManagerFactoryRef = "mainEntityManagerFactory",
    transactionManagerRef = "mainTransactionManager"
)
public class MainDataSourceConfig {

    @Primary
    @Bean
    @ConfigurationProperties("app.datasource.main")
    public DataSourceProperties mainDataSourceProperties() {
        return new DataSourceProperties();
    }

    @Primary
    @Bean
    public DataSource mainDataSource() {
        return mainDataSourceProperties().initializeDataSourceBuilder().build();
    }

    @Primary
    @Bean(initMethod = "migrate")
    public Flyway mainFlyway() {
        return Flyway.configure()
            .dataSource(mainDataSource())
            .locations("classpath:db/migration/main")
            .load();
    }

    @Primary
    @Bean
    public LocalContainerEntityManagerFactoryBean mainEntityManagerFactory(
            EntityManagerFactoryBuilder builder,
            @Qualifier("mainFlyway") Flyway flyway) {
        return builder
            .dataSource(mainDataSource())
            .packages("com.pennyso.backend.transaction", "com.pennyso.backend.account", "com.pennyso.backend.bill", "com.pennyso.backend.budget", "com.pennyso.backend.tenant")
            .persistenceUnit("main")
            .build();
    }

    @Primary
    @Bean
    public PlatformTransactionManager mainTransactionManager(
            @Qualifier("mainEntityManagerFactory") @NonNull EntityManagerFactory emf) {
        return new JpaTransactionManager(emf);
    }
}
