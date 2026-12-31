package com.yunshangxiang;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * 香云柱小程序后端接口（Java 8 + Spring Boot 2.7 + MySQL）。
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class ShangxiangApplication {

    public static void main(String[] args) {
        SpringApplication.run(ShangxiangApplication.class, args);
    }
}
