'use strict';
const client = window.supabase.createClient(teaRoomConfig.url, teaRoomConfig.key, {
  auth: {storageKey: 'kartechnic-tea-room-auth', flowType: 'pkce', detectSessionInUrl: false}
});
const request = document.getElementById('request');
const change = document.getElementById('change');
const message = text => { document.getElementById('status').textContent = text; };
const callback = location.origin + location.pathname;
const recoveryKey = 'kartechnic-tea-recovery-user';

async function initialise() {
  const params = new URL(location.href).searchParams;
  const fragment = new URLSearchParams(location.hash.slice(1));
  const code = params.get('code');
  history.replaceState(null, '', callback);
  if (params.has('error') || fragment.has('error')) throw Error('This link is invalid or has expired. Request a new reset link.');
  if (code) {
    const {data,error} = await client.auth.exchangeCodeForSession(code);
    if (error || !data.user) throw Error('Open the newest reset link in the browser where you requested it. If it has expired, request a new one.');
    sessionStorage.setItem(recoveryKey, data.user.id);
  }
  const {data} = await client.auth.getSession();
  if (data.session && sessionStorage.getItem(recoveryKey) === data.session.user.id) {
    document.getElementById('heading').textContent = 'Choose a new password';
    change.hidden = false;
    change.elements.password.focus();
  } else {
    request.hidden = false;
  }
}
function submit(form, work) {
  form.onsubmit = async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try { await work(); }
    catch (error) { message(error.status === 429 ? 'Too many email requests. Please try again later.' : error.message); }
    finally { button.disabled = false; }
  };
}
submit(request, async () => {
  const {error} = await client.auth.resetPasswordForEmail(request.elements.email.value.trim(), {redirectTo: callback});
  if (error) throw error;
  request.hidden = true;
  message('If this email is registered, check your inbox. Open the newest reset link in this browser.');
});
submit(change, async () => {
  if (change.elements.password.value !== change.elements.confirmation.value) throw Error('The passwords do not match.');
  const {data} = await client.auth.getSession();
  if (!data.session || data.session.user.id !== sessionStorage.getItem(recoveryKey)) throw Error('Your session has changed. Open a fresh reset link.');
  const {error} = await client.auth.updateUser({password: change.elements.password.value});
  if (error) throw error;
  sessionStorage.removeItem(recoveryKey);
  change.reset();
  change.hidden = true;
  message('Your password has been updated. You can now return to the Tea Room.');
});
initialise().catch(error => {
  sessionStorage.removeItem(recoveryKey);
  request.hidden = false;
  message(error.message);
});
