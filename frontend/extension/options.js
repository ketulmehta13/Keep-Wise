const input = document.getElementById('url');
const status = document.getElementById('status');

chrome.storage.sync.get('serverUrl').then(({ serverUrl }) => {
  input.value = serverUrl || self.KEEPWISE_DEFAULT_URL;
});

document.getElementById('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  let url;
  try {
    url = new URL(input.value.trim());
    if (!/^https?:$/.test(url.protocol)) throw new Error('bad');
  } catch {
    status.textContent = ' Enter a web address starting with https://';
    status.style.color = '#b91c1c';
    return;
  }
  await chrome.storage.sync.set({ serverUrl: url.origin === new URL(self.KEEPWISE_DEFAULT_URL).origin ? '' : url.origin });
  status.style.color = '';
  status.textContent = ' Saved';
});
