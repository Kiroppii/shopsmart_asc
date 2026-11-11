const FIELD_LABELS = { customerName: 'full name', email: 'email address', address: 'delivery address', items: 'cart items' };

// Turns the API's INVALID_ORDER details into a message that names the fields to fix.
export function describeOrderError(error) {
  const fields = Object.keys(error?.details?.fieldErrors ?? {}).filter((field) => error.details.fieldErrors[field]?.length);
  if (error?.code !== 'INVALID_ORDER' || fields.length === 0) return error?.message || 'The order could not be placed.';
  return `Please check your ${fields.map((field) => FIELD_LABELS[field] || field).join(', ')}.`;
}
