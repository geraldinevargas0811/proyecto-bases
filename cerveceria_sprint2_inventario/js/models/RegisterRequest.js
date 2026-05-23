/* ============================================================
   RegisterRequest — DTO alineado con backend RegisterRequest
   POST /api/v1/auth/register (RF-SEG-01)
   ============================================================ */

class RegisterRequest {

  constructor({ name, email, password }) {
    this.name     = (name || '').trim();
    this.email    = (email || '').trim();
    this.password = password || '';
  }

  static fromForm(form) {
    return new RegisterRequest({
      name:     form.elements.namedItem('name')?.value,
      email:    form.elements.namedItem('email')?.value,
      password: form.elements.namedItem('password')?.value
    });
  }

  toJSON() {
    return {
      name:     this.name,
      email:    this.email,
      password: this.password
    };
  }

}
