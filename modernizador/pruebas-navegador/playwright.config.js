import { defineConfig } from '@playwright/test';

const dotnet = process.env.DOTNET_ROOT ? `"${process.env.DOTNET_ROOT}/dotnet"` : 'dotnet';

export default defineConfig({
  testDir: '.',
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: 'line',
  use: { baseURL: 'http://localhost:4119' },
  webServer: {
    command: `${dotnet} ../web/bin/Release/net10.0/Modernizador.Web.dll --contentRoot ../../.. --urls http://localhost:4119`,
    url: 'http://localhost:4119/health',
    env: { Limites__CalculosPorMinuto: '0' },
    reuseExistingServer: false,
  },
});
