package com.mishamath.backend.config;

import org.springframework.boot.orm.jpa.EntityManagerFactoryBuilder;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.orm.jpa.JpaVendorAdapter;
import org.springframework.orm.jpa.vendor.HibernateJpaVendorAdapter;

import java.util.HashMap;
import java.util.Map;

/**
 * Building blocks shared by both datasource configs (MainDataSourceConfig,
 * CustomerMasterDataSourceConfig). Needed manually because DataSourceAutoConfiguration /
 * HibernateJpaAutoConfiguration are excluded in BackendApplication — a single-datasource
 * autoconfig can't represent two independent databases.
 */
@Configuration
public class JpaSharedConfig {

    @Bean
    public JpaVendorAdapter jpaVendorAdapter() {
        HibernateJpaVendorAdapter adapter = new HibernateJpaVendorAdapter();
        adapter.setGenerateDdl(false);
        adapter.setShowSql(false);
        return adapter;
    }

    // The EntityManagerFactoryBuilder(JpaVendorAdapter, Map, PersistenceUnitManager)
    // constructor is deprecated for removal in Spring Boot 4; the build warns about it on
    // every compile. Replacing it is a prerequisite for the 4.x upgrade Dependabot is
    // already proposing, and needs both datasource configs changed together.
    @Bean
    public EntityManagerFactoryBuilder entityManagerFactoryBuilder(JpaVendorAdapter jpaVendorAdapter) {
        Map<String, Object> jpaProperties = new HashMap<>();
        // ddl-auto: validate — Flyway owns schema changes, Hibernate just checks it matches.
        jpaProperties.put("hibernate.hbm2ddl.auto", "validate");
        return new EntityManagerFactoryBuilder(jpaVendorAdapter, jpaProperties, null);
    }
}
