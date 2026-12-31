package com.pennyso.backend.account;

import java.math.BigDecimal;

/**
 * Request body for create (POST) and update (PUT). Create needs every field. On update a
 * null field is left unchanged, the same as TransactionRequest.
 */
public record AccountRequest(String name, String kind, String type, BigDecimal balance) {}
