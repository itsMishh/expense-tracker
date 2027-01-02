package com.pennyso.backend.budget;

import java.math.BigDecimal;

/**
 * Request body for create (POST) and update (PUT). Create needs every field.
 * On update a null field is left unchanged, the same as TransactionRequest.
 */
public record BudgetRequest(String category, BigDecimal limit, String period) {}
