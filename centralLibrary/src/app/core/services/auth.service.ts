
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
}

export interface LibrarianDetails {
  id: number;
  fullName: string;
  email: string;
  mobileNumber: string | null;
  role: string;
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
  [key: string]: unknown;
}

export interface PendingFaceRegistration {
  id: number;
  studentName: string;
  email: string;
  mobileNumber: string;
  department: string;
  studentClass: string;
  createdAt: string;
  faceRegistrationStatus: string;
}

export interface PendingFaceRegistrationsResponse {
  success: boolean;
  count: number;
  students: PendingFaceRegistration[];
}

export interface FaceRegistrationActionResponse {
  success: boolean;
  message: string;
}

// ======================================
// AUTH SERVICE
// ======================================

@Injectable({
  providedIn: 'root'
})
export class AuthService {

  private readonly TOKEN_KEY = 'authToken';
  private readonly ROLE_KEY = 'userRole';
  private readonly STUDENT_KEY = 'studentDetails';

  private readonly AUTH_API = `${environment.apiUrl}/auth`;

  private readonly STUDENT_AUTH_API =
    `${environment.apiUrl}/student-auth`;

  constructor(
    private router: Router,
    private http: HttpClient
  ) {}

  // ======================================
  // SESSION CHECK
  // ======================================

  isLoggedIn(): boolean {
    return !!localStorage.getItem(this.TOKEN_KEY);
  }

  getToken(): string | null {
    return localStorage.getItem(this.TOKEN_KEY);
  }

  getRole(): string | null {
    return localStorage.getItem(this.ROLE_KEY);
  }

  // ======================================
  // LIBRARIAN AUTH HEADERS
  // ======================================

  private getLibrarianHeaders(): HttpHeaders {
    const token = this.getToken();

    return new HttpHeaders({
      Authorization: `Bearer ${token || ''}`,
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache'
    });
  }

  // ======================================
  // PENDING FACE REGISTRATIONS
  // ======================================

  getPendingFaceRegistrations():
    Observable<PendingFaceRegistrationsResponse> {

    return this.http.get<PendingFaceRegistrationsResponse>(
      `${this.AUTH_API}/librarian/face-registrations/pending`,
      {
        headers: this.getLibrarianHeaders(),
        params: {
          _t: Date.now().toString()
        }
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
      `${this.AUTH_API}/librarian/face-registrations/${studentId}/approve`,
      {},
      {
        headers: this.getLibrarianHeaders()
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
      `${this.AUTH_API}/librarian/face-registrations/${studentId}/reject`,
      {},
      {
        headers: this.getLibrarianHeaders()
      }
    );
  }

  // ======================================
  // SAVE SESSION
  // ======================================

  setSession(
    token: string,
    role: string,
    student?: StudentDetails
  ): void {

    localStorage.setItem(this.TOKEN_KEY, token);
    localStorage.setItem(this.ROLE_KEY, role);

    if (student) {
      localStorage.setItem(
        this.STUDENT_KEY,
        JSON.stringify(student)
      );
    } else {
      localStorage.removeItem(this.STUDENT_KEY);
    }
  }

  // ======================================
  // GET STUDENT DETAILS
  // ======================================

  getStudent(): StudentDetails | null {

    const data = localStorage.getItem(this.STUDENT_KEY);

    if (!data) {
      return null;
    }

    try {
      return JSON.parse(data) as StudentDetails;
    } catch {
      localStorage.removeItem(this.STUDENT_KEY);
      return null;
    }
  }

  // ======================================
  // GET LIBRARIAN DETAILS
  // ======================================

  getLibrarian(): LibrarianDetails | null {

    const data = localStorage.getItem('librarianDetails');

    if (!data) {
      return null;
    }

    try {
      return JSON.parse(data) as LibrarianDetails;
    } catch {
      localStorage.removeItem('librarianDetails');
      return null;
    }
  }

  // ======================================
  // REAL LIBRARIAN LOGIN
  // ======================================

  librarianLogin(
    identifier: string,
    password: string
  ): Observable<AuthResponse> {

    if (!identifier.trim() || !password) {
      return throwError(() => ({
        error: {
          message: 'Please enter email/mobile number and password.'
        }
      }));
    }

    return this.http.post<AuthResponse>(
      `${this.AUTH_API}/librarian/login`,
      {
        identifier: identifier.trim(),
        password
      }
    ).pipe(
      tap(response => {

        if (
          !response.token ||
          (
            response.role !== 'LIBRARIAN' &&
            response.librarian?.role !== 'LIBRARIAN'
          )
        ) {
          throw new Error('Invalid librarian login response.');
        }

        this.setSession(
          response.token,
          'LIBRARIAN'
        );

        if (response.librarian) {
          localStorage.setItem(
            'librarianDetails',
            JSON.stringify(response.librarian)
          );
        }
      })
    );
  }

  // ======================================
  // REAL STUDENT FACE LOGIN
  // ======================================

  recognizeStudent(
    photo: Blob
  ): Observable<AuthResponse> {

    if (!photo || photo.size === 0) {
      return throwError(() => ({
        error: {
          message: 'Please capture your face photo.'
        }
      }));
    }

    if (photo.size > 5 * 1024 * 1024) {
      return throwError(() => ({
        error: {
          message: 'Image must be smaller than 5MB.'
        }
      }));
    }

    const formData = new FormData();

    formData.append(
      'image',
      photo,
      'student-login.jpg'
    );

    return this.http.post<AuthResponse>(
      `${this.STUDENT_AUTH_API}/face-login`,
      formData
    ).pipe(
      tap(response => {

        if (
          !response.success ||
          !response.token ||
          !response.student
        ) {
          throw new Error(
            response.message || 'Invalid student login response.'
          );
        }

        this.setSession(
          response.token,
          'STUDENT',
          {
            ...response.student,
            role: 'STUDENT'
          }
        );
      })
    );
  }

  // ======================================
  // LOGOUT
  // ======================================

  logout(): void {

    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.ROLE_KEY);
    localStorage.removeItem(this.STUDENT_KEY);
    localStorage.removeItem('librarianDetails');

    this.router.navigate(['/']);
  }
}
