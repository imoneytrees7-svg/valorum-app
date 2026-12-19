// Synthetic account and data, only served by the development server; not in dist.
import {createRoot} from 'react-dom/client';
import {unlock} from '../src/auth/vault';
import {acceptRemote} from '../src/offline/store';
import App from '../src/App';
import fixture from './fixture';
import '../src/index.css';
import '../src/mobile/mobile.css';
await unlock('mobile@example.test','Synthetic-only-9!',{user_id:'mobile-test',email:'mobile@example.test',username:'mobile',role:'member',enabled:true,registration_source:'invitation',access_type:'invitation'});
localStorage.setItem('valorum-auto-mobile-test','false');
await acceptRemote('months',fixture.tables.months[0]);
createRoot(document.getElementById('root')!).render(<App/>);
