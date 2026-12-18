const app = document.getElementById('app');
if (!app) {
  throw new Error('Missing #app element');
}
const heading = document.createElement('h1');
heading.textContent = 'WHITEOUT';
app.append(heading);
