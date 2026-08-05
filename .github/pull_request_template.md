**What this changes**


**Why**


**Closes** #

**Touches** (check what applies)
- [ ] Frontend (which page: dashboard / daily / weekly / monthly / budget / expenses / earnings / analytics / login / signup)
- [ ] Backend (`main` DB / `customer_master` DB / API endpoint)
- [ ] Flyway migration (new file — confirm version ordering)
- [ ] Import/export
- [ ] Auth (signup/login/tenant)
- [ ] Docker / CI

**How I tested**


**Checklist**
- [ ] `npm run build` passes
- [ ] `mvn test` passes in `backend/`
- [ ] Ran `npm run sync-csp` if a backend origin changed
- [ ] No secrets added to env vars, `.env`, or committed files
