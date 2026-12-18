// SCRUM-9: retry a FAILED email without affecting the original business operation.

function createRetryService({ model, emailLogModel, emailService }) {
  async function retryFailed(id) {
    const original = await emailLogModel.getLog(id);
    if (!original) return { code: 404, error: 'Email not found.' };
    if (original.status !== 'failed') return { code: 409, error: 'Only failed emails can be retried.' };

    let attemptId;
    try {
      attemptId = await model.claimRetry(id);
    } catch (err) {
      // Two concurrent admins may reach the partial unique index together.
      if (err.code === '23505') return { code: 409, error: 'This email is already being retried or was retried successfully.' };
      throw err;
    }
    if (!attemptId) return { code: 409, error: 'This email is already being retried or was retried successfully.' };

    // Do not reuse the original [for email] testing prefix; sendEmail recreates
    // that prefix if EMAIL_REDIRECT_TO is configured.
    const subject = String(original.subject).replace(/^\[for [^\]]*\] /, '');
    let result;
    try {
      result = await emailService.sendEmail({
        kind: original.kind,
        to: original.to_email,
        subject,
        html: original.html,
        studentId: original.student_id,
        refType: original.ref_type,
        refId: original.ref_id,
      });
    } catch (err) {
      // sendEmail normally catches delivery failures, but keep the audit entry
      // correct even if another unexpected exception occurs.
      result = { ok: false, status: 'failed', logId: null, error: err.message || String(err) };
    }

    await model.completeRetry(attemptId, result);
    return {
      code: result.ok ? 200 : 502,
      ok: result.ok,
      status: result.status,
      log_id: result.logId,
      error: result.error,
      retry_id: attemptId,
    };
  }

  return { retryFailed };
}

async function retryFailed(id) {
  const service = createRetryService({
    model: require('../models/emailRetryModel'),
    emailLogModel: require('../models/emailLogModel'),
    emailService: require('./emailService'),
  });
  return service.retryFailed(id);
}

module.exports = { createRetryService, retryFailed };
