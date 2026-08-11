package com.mishamath.backend.config;

import org.springframework.boot.jpa.EntityManagerFactoryBuilder;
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

    @Bean
    public EntityManagerFactoryBuilder entityManagerFactoryBuilder(JpaVendorAdapter jpaVendorAdapter) {
        Map<String, Object> jpaProperties = new HashMap<>();
        // ddl-auto: validate — Flyway owns schema changes, Hibernate just checks it matches.
        jpaProperties.put("hibernate.hbm2ddl.auto", "validate");
        // Spring Boot 4 takes the JPA properties as a Function<DataSource, Map> (so they can
        // vary per datasource) rather than a plain Map; ours are the same for both, so ignore
        // the datasource and hand back the one map.
        return new EntityManagerFactoryBuilder(jpaVendorAdapter, dataSource -> jpaProperties, null);
    }
}
