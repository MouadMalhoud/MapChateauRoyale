import './styles.css';
import { currentMember, signOut } from './api.js';
import { safe } from './ui.js';
import { renderLogin } from './auth.js';
import { renderPlan } from './planView.js';

const app = document.getElementById('app');

const showPlan = (member) =>
  renderPlan(app, member, async () => {
    await signOut();
    renderLogin(app, showPlan);
  });

safe(async () => {
  const member = await currentMember();
  if (member) showPlan(member);
  else renderLogin(app, showPlan);
})();
