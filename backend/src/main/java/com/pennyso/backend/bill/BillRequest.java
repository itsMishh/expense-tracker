package com.pennyso.backend.bill;

import java.math.BigDecimal;
import java.util.List;

/**
 * Request body for create (POST) and update (PUT). Create needs every field but paidMonths.
 * On update a null field is left unchanged, the same as TransactionRequest.
 *
 * paidMonths is only read on create, so undoing a delete can bring the ticks back with the
 * bill. Ticking an existing bill goes through /{id}/payments/{month}.
 */
public record BillRequest(String name, BigDecimal amount, Integer dayOfMonth, List<String> paidMonths) {}
