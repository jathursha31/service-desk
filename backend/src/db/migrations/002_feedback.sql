-- Customer satisfaction feedback, captured once a request is resolved
-- (recorded by the technician or a manager after speaking to the customer).

ALTER TABLE service_requests ADD COLUMN satisfaction_rating INTEGER CHECK (satisfaction_rating BETWEEN 1 AND 5);
ALTER TABLE service_requests ADD COLUMN satisfaction_comment TEXT;
ALTER TABLE service_requests ADD COLUMN rated_at TEXT;
ALTER TABLE service_requests ADD COLUMN rated_by INTEGER REFERENCES users(id);

-- Defence in depth: feedback only on resolved requests, and never overwritten.
CREATE TRIGGER service_requests_feedback_rules
BEFORE UPDATE OF satisfaction_rating ON service_requests
WHEN NEW.satisfaction_rating IS NOT NULL
 AND (NEW.status <> 'RESOLVED' OR (OLD.satisfaction_rating IS NOT NULL AND OLD.satisfaction_rating <> NEW.satisfaction_rating))
BEGIN
  SELECT RAISE(ABORT, 'feedback can only be recorded once, on a resolved request');
END;

CREATE INDEX idx_requests_resolved_at ON service_requests (resolved_at);
