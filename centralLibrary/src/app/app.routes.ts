
import { Routes } from '@angular/router';

import { Home } from './features/Home/home';
import { LibrarianLogin } from './features/librarian-login/librarian-login';
import { StudentLogin } from './features/student-login/student-login';
import { StudentRegister } from './features/student-register/student-register';
import { LibrarianDashboard } from './features/librarian-dashboard/librarian-dashboard';
import { StudentDashboard } from './features/student-dashboard/student-dashboard';
import { FaceDetection } from './features/face-detection/face-detection';

export const routes: Routes = [
  { path: '', component: Home },

  { path: 'librarian/login', component: LibrarianLogin },

  { path: 'student/login', component: StudentLogin },

  { path: 'student/register', component: StudentRegister },

  { path: 'librarian/dashboard', component: LibrarianDashboard },

  { path: 'student/dashboard', component: StudentDashboard },

  { path: 'student/face-detection', component: FaceDetection },

  { path: '**', redirectTo: '' }
];
