import type { CapacitorConfig } from '@capacitor/cli';
const config: CapacitorConfig = {
 appId:'br.com.valorumdash.app',appName:'Valorum',webDir:'dist',
 server:{androidScheme:'https'},
 plugins:{SplashScreen:{launchAutoHide:true,backgroundColor:'#08172b'},Keyboard:{resize:'body'}},
};
export default config;
