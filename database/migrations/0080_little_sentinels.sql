CREATE INDEX "customer_account_merges_merged_at_idx" ON "customer_account_merges" USING btree ("merged_at");--> statement-breakpoint
CREATE INDEX "customer_otp_created_at_idx" ON "customer_otp_challenges" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "customer_preference_signals_last_signal_idx" ON "customer_preference_signals" USING btree ("last_signal_at");