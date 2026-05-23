/* ============================================================
   REGISTER.JS — Registro inicial de administrador (RF-SEG-01)
   ============================================================ */

class RegisterPage {

  constructor() {
    this.form       = document.getElementById('register-form');
    this.nameInput  = document.getElementById('name');
    this.emailInput = document.getElementById('email');
    this.passInput  = document.getElementById('password');
    this.confirmInput = document.getElementById('password-confirm');
    this.btnSubmit  = document.getElementById('btn-submit');
    this.alertBox   = document.getElementById('register-alert');
    this.alertMsg   = document.getElementById('register-alert-msg');
    this.togglePass = document.getElementById('toggle-pass');
    this.toggleConfirm = document.getElementById('toggle-pass-confirm');
  }

  init() {
    if (Auth.isAuthenticated()) {
      Auth.redirectByRole(Auth.getRole());
      return;
    }

    Validaciones.attachLiveValidation(this.nameInput, 'required', 'El nombre');
    Validaciones.attachLiveValidation(this.emailInput, 'email');
    Validaciones.attachLiveValidation(this.passInput, 'password');
    Validaciones.attachLiveValidation(this.confirmInput, 'password');

    this.togglePass?.addEventListener('click', () => this._toggleVisibility(this.passInput, this.togglePass));
    this.toggleConfirm?.addEventListener('click', () =>
      this._toggleVisibility(this.confirmInput, this.toggleConfirm));

    this.form.addEventListener('submit', (e) => this.handleSubmit(e));

    window.addEventListener('load', () => this.nameInput?.focus());
  }

  _toggleVisibility(input, btn) {
    const isPass = input.type === 'password';
    input.type = isPass ? 'text' : 'password';
    btn.textContent = isPass ? '🙈' : '👁';
  }

  showAlert(msg) {
    this.alertMsg.textContent = msg;
    this.alertBox.classList.add('visible');
    this.alertBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  hideAlert() {
    this.alertBox.classList.remove('visible');
  }

  validate() {
    const okName = Validaciones.validateRequired(this.nameInput, 'El nombre');
    const okEmail = Validaciones.validateEmail(this.emailInput);
    const okPass = Validaciones.validatePassword(this.passInput);

    if (!okName || !okEmail || !okPass) return false;

    if (this.passInput.value !== this.confirmInput.value) {
      Validaciones.setError(this.confirmInput, 'Las contraseñas no coinciden.');
      return false;
    }

    Validaciones.setValid(this.confirmInput);
    return true;
  }

  _isConflict409(err) {
    if (err?.status === 409) return true;
    const msg = (err?.message || '').toLowerCase();
    return msg.includes('administrador activo')
      || msg.includes('registro está deshabilitado')
      || msg.includes('ya está registrado');
  }

  async handleSubmit(e) {
    e.preventDefault();
    this.hideAlert();

    if (!this.validate()) return;

    UI.setLoading(this.btnSubmit, true);

    try {
      const payload = RegisterRequest.fromForm(this.form);
      await Auth.register(payload.toJSON());

      UI.toast('Administrador registrado. Ya puedes iniciar sesión.', 'success', 3500);

      setTimeout(() => {
        window.location.href = 'login.html';
      }, 1200);

    } catch (err) {
      UI.setLoading(this.btnSubmit, false);

      if (this._isConflict409(err)) {
        this.showAlert(err.message || 'El registro no está disponible.');
        setTimeout(() => { window.location.href = 'login.html'; }, 2000);
        return;
      }

      this.showAlert(err.message || 'No se pudo completar el registro.');
    }
  }

}

document.addEventListener('DOMContentLoaded', () => {
  new RegisterPage().init();
});
