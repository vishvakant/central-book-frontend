
import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import {
  HttpClient,
  HttpHeaders
} from '@angular/common/http';

import { Observable, throwError } from 'rxjs';
import { tap } from 'rxjs/operators';

import { environment } from '../environments/environment';

// ======================================
// AUTH INTERFACES
// ======================================

export interface AuthResponse {
  success?: boolean;
  message?: string;
  token: string;
  role?: string;
  student?: StudentDetails;
  librarian?: LibrarianDetails;
  user?: any;
}

export interface StudentDetails {
  id?: number;
  studentName?: string;
  name?: string;
  email?: string;
  mobileNumber?: string | null;
  department?: string;
  studentClass?: string;
  role?: string;
  photo?: string | null;

  [key: string]: unknown;
}

export interface LibrarianDetails {
  id?: number;
  name?: string;
  fullName?: string;
  email?: string;
  mobileNumber?: string;
  role?: string;

  [key: string]: unknown;
}

// ======================================
// PENDING FACE REGISTRATION INTERFACE
// ======================================

export interface PendingFaceRegistration {
  id: number;
  studentName?: string;
  name?: string;
  email?: string | null;
  mobileNumber?: string | null;
  department?: string | null;
  studentClass?: string | null;
  photo?: string | null;
  faceRegistrationStatus?: string;
  createdAt?: string;
}

export interface FaceRegistrationListResponse {
  success: boolean;
  message?: string;
  count?: number;
  students: PendingFaceRegistration[];
}

export interface FaceRegistrationActionResponse {
  success: boolean;
  status?: string;
  message: string;
  student?: PendingFaceRegistration;
}

// ======================================
// AUTH SERVICE
// ======================================

@Injectable({
  providedIn: 'root'
})
export class AuthService {

  private readonly API_URL = environment.apiUrl;

  // Backend app.js:
  // app.use('/api/auth', authRoutes);

  private readonly LIBRARIAN_AUTH_API =
    `${this.API_URL}/auth/librarian`;

  // Backend app.js:
  // app.use('/api/student-auth', studentAuthRoutes);

  private readonly STUDENT_AUTH_API =
    `${this.API_URL}/student-auth`;

private readonly STUDENTS_API =
  `${this.API_URL}/students/face-registrations`;

  private readonly TOKEN_KEY = 'authToken';
  private readonly ROLE_KEY = 'userRole';
  private readonly STUDENT_KEY = 'studentDetails';
  private readonly LIBRARIAN_KEY = 'librarianDetails';

  constructor(
    private http: HttpClient,
    private router: Router
  ) {}

  // ======================================
  // LIBRARIAN LOGIN
  // ======================================

  librarianLogin(
    identifier: string,
    password: string
  ): Observable<AuthResponse> {

    return this.http.post<AuthResponse>(
      `${this.LIBRARIAN_AUTH_API}/login`,
      {
        identifier,
        password
      }
    ).pipe(
      tap(response => {

        if (response?.token) {

          const librarian =
            response.librarian ||
            response.user ||
            {};

          this.setSession(
            response.token,
            'LIBRARIAN',
            {
              ...librarian,
              name: librarian.fullName || librarian.name,
              role: 'LIBRARIAN'
            }
          );
        }

      })
    );
  }

  // ======================================
  // STUDENT FACE LOGIN
  // ======================================

  recognizeStudent(
    photo: Blob
  ): Observable<AuthResponse> {

    const formData = new FormData();

    formData.append(
      'image',
      photo,
      'student-face.jpg'
    );

    return this.http.post<AuthResponse>(
      `${this.STUDENT_AUTH_API}/face-login`,
      formData
    ).pipe(
      tap(response => {

        if (response?.token && response?.student) {

          this.setSession(
            response.token,
            'STUDENT',
            {
              ...response.student,
              role: 'STUDENT'
            }
          );

        }

      })
    );
  }

  // ======================================
  // GET PENDING FACE REGISTRATIONS
  // ======================================

  getPendingFaceRegistrations():
    Observable<FaceRegistrationListResponse> {

    return this.http.get<FaceRegistrationListResponse>(
      `${this.STUDENTS_API}/pending`,
      {
        headers: this.getAuthHeaders()
      }
    );
  }

  // ======================================
  // APPROVE FACE REGISTRATION
  // ======================================

  approveFaceRegistration(
    studentId: number
  ): Observable<FaceRegistrationActionResponse> {

    return this.http.patch<FaceRegistrationActionResponse>(
      `${this.STUDENTS_API}/${studentId}/approve`,
      {},
      {
        headers: this.getAuthHeaders()
      }
    );
  }

  // ======================================
  // REJECT FACE REGISTRATION
  // ======================================

  rejectFaceRegistration(
    studentId: number
  ): Observable<FaceRegistrationActionResponse> {

    return this.http.patch<FaceRegistrationActionResponse>(
      `${this.STUDENTS_API}/${studentId}/reject`,
      {},
      {
        headers: this.getAuthHeaders()
      }
    );
  }

  // ======================================
  // SAVE LOGIN SESSION
  // ======================================

  private setSession(
    token: string,
    role: string,
    userDetails?: StudentDetails | LibrarianDetails
  ): void {

    localStorage.setItem(
      this.TOKEN_KEY,
      token
    );

    localStorage.setItem(
      this.ROLE_KEY,
      role
    );

    if (role === 'STUDENT' && userDetails) {

      localStorage.setItem(
        this.STUDENT_KEY,
        JSON.stringify(userDetails)
      );

      localStorage.removeItem(
        this.LIBRARIAN_KEY
      );

    }

    if (role === 'LIBRARIAN' && userDetails) {

      localStorage.setItem(
        this.LIBRARIAN_KEY,
        JSON.stringify(userDetails)
      );

      localStorage.removeItem(
        this.STUDENT_KEY
      );

    }
  }

  // ======================================
  // GET TOKEN
  // ======================================

  getToken(): string | null {

    return localStorage.getItem(
      this.TOKEN_KEY
    );
  }

  // ======================================
  // GET USER ROLE
  // ======================================

  getUserRole(): string | null {

    return localStorage.getItem(
      this.ROLE_KEY
    );
  }

  // ======================================
  // GET STUDENT DETAILS
  // ======================================

  getStudent(): StudentDetails | null {

    const studentData =
      localStorage.getItem(this.STUDENT_KEY);

    if (!studentData) {
      return null;
    }

    try {

      return JSON.parse(studentData) as StudentDetails;

    } catch (error) {

      console.error(
        'Unable to read student details:',
        error
      );

      return null;
    }
  }

  // ======================================
  // GET LIBRARIAN DETAILS
  // ======================================

  getLibrarian(): LibrarianDetails | null {

    const librarianData =
      localStorage.getItem(this.LIBRARIAN_KEY);

    if (!librarianData) {
      return null;
    }

    try {

      return JSON.parse(librarianData) as LibrarianDetails;

    } catch (error) {

      console.error(
        'Unable to read librarian details:',
        error
      );

      return null;
    }
  }

  // ======================================
  // GET CURRENT USER
  // ======================================

  getCurrentUser():
    StudentDetails | LibrarianDetails | null {

    const role = this.getUserRole();

    if (role === 'STUDENT') {
      return this.getStudent();
    }

    if (role === 'LIBRARIAN') {
      return this.getLibrarian();
    }

    return null;
  }

  // ======================================
  // CHECK LOGIN STATUS
  // ======================================

  isLoggedIn(): boolean {

    return !!this.getToken();
  }

  // ======================================
  // CHECK STUDENT LOGIN
  // ======================================

  isStudent(): boolean {

    return (
      this.isLoggedIn() &&
      this.getUserRole() === 'STUDENT'
    );
  }

  // ======================================
  // CHECK LIBRARIAN LOGIN
  // ======================================

  isLibrarian(): boolean {

    return (
      this.isLoggedIn() &&
      this.getUserRole() === 'LIBRARIAN'
    );
  }

  // ======================================
  // AUTHORIZATION HEADERS
  // ======================================

  getAuthHeaders(): HttpHeaders {

    const token = this.getToken();

    return new HttpHeaders({
      Authorization: token
        ? `Bearer ${token}`
        : ''
    });
  }

  // ======================================
  // LOGOUT
  // ======================================

  logout(): void {

    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.ROLE_KEY);
    localStorage.removeItem(this.STUDENT_KEY);
    localStorage.removeItem(this.LIBRARIAN_KEY);

    this.router.navigate(['/']);
  }

  // ======================================
  // STUDENT LOGOUT
  // ======================================

  studentLogout(): void {

    this.logout();
  }

  // ======================================
  // LIBRARIAN LOGOUT
  // ======================================

  librarianLogout(): void {

    this.logout();
  }

  // ======================================
  // HANDLE AUTH ERROR
  // ======================================

  handleAuthError(error: any): Observable<never> {

    console.error(
      'Authentication Error:',
      error
    );

    if (
      error?.status === 401 ||
      error?.status === 403
    ) {
      this.logout();
    }

    return throwError(
      () => error
    );
  }

}
