-- Execute as migration owner. Pre-create last_piece_app as a non-owner login.
GRANT USAGE ON SCHEMA public TO last_piece_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON app_user, identity_account, auth_session, verification TO last_piece_app;
GRANT SELECT ON organization, membership, role, permission, role_permission TO last_piece_app;
GRANT UPDATE (name, updated_at) ON organization TO last_piece_app;
GRANT SELECT (id, org_id, email, role_id, expires_at, accepted_at, revoked_at) ON invitation TO last_piece_app;
GRANT SELECT, INSERT ON model_revision, model_batch TO last_piece_app;
GRANT SELECT, INSERT, UPDATE ON model_project, model_contract, model_movement, model_recipe, model_reservation TO last_piece_app;
GRANT SELECT, INSERT, UPDATE ON model_facility, model_installment, model_repayment TO last_piece_app;
GRANT SELECT, INSERT ON sim_snapshot, sim_revision, sim_scenario, sim_run TO last_piece_app;
GRANT SELECT, INSERT ON decision_revision, decision_source TO last_piece_app;
GRANT SELECT, INSERT ON assistant_thread, assistant_event TO last_piece_app;
GRANT SELECT, INSERT ON export_audit TO last_piece_app;
GRANT UPDATE (archived,head) ON sim_scenario TO last_piece_app;
GRANT UPDATE (status,started,finished,lease,expires,progress,error,result) ON sim_run TO last_piece_app;
GRANT SELECT, INSERT, UPDATE ON model_profile, model_branch, model_unit, model_period, model_category, model_item, model_variant, model_price, model_party, model_employee, model_location, model_stock, model_resource, model_capacity, model_order, model_line, model_invoice, model_payment, model_expense, model_account, model_entry, model_commitment TO last_piece_app;
