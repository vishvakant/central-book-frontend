
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';

import { environment } from '../environments/environment';
import { AuthService } from './auth.service';

// ======================================
// API RESPONSE INTERFACES
// ======================================

export interface StudentLibraryBook {
  id: number;
  title: string;
  author: string | null;
  category: string | null;
  isbn: string | null;
  totalCopies: number;
  availableCopies: number;
  cover: string | null;
  description?: string | null;
}

export interface StudentBookRequest {
  id: number;
  studentId: number;
  bookId: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ISSUED';
  requestDate: string;
  updatedAt: string;
  book: StudentLibraryBook;
}

export interface StudentIssuedBook {
  id: number;
  studentId: number;
  bookId: number;
  issueDate: string;
  dueDate: string;
  returnDate: string | null;
  status: 'ISSUED' | 'RETURN_REQUESTED' | 'RETURNED' | 'OVERDUE';
  book: StudentLibraryBook;
}

export interface StudentLibraryHistory {
  id: number;
  studentId: number;
  bookId: number;
  action: string;
  actionDate: string;
  description: string | null;
  book: StudentLibraryBook;
}

export interface StudentLibraryNotification {
  id: number;
  studentId: number;
  title: string;
  message: string;
  type: 'DUE_SOON' | 'OVERDUE' | 'REQUEST_UPDATE' | 'RETURN_UPDATE';
  isRead: boolean;
  createdAt: string;
}

export interface StudentLibraryApiResponse<T> {
  success: boolean;
  message?: string;
  count?: number;
  books?: T[];
  requests?: T[];
  issuedBooks?: T[];
  history?: T[];
  notifications?: T[];
  request?: T;
  issuedBook?: T;
}

// ======================================
// STUDENT LIBRARY API SERVICE
// ======================================

@Injectable({
  providedIn: 'root'
})
export class StudentLibraryApiService {

  private readonly API =
    `${environment.apiUrl}/student-library`;

  constructor(
    private http: HttpClient,
    private auth: AuthService
  ) {}

  // ======================================
  // AUTHORIZATION HEADERS
  // ======================================

  private get options() {
    return {
      headers: this.auth.getAuthHeaders()
    };
  }

  // ======================================
  // GET AVAILABLE BOOKS
  // ======================================

  getBooks(
    search: string = '',
    category: string = ''
  ): Observable<StudentLibraryApiResponse<StudentLibraryBook>> {

    let params = new HttpParams();

    if (search.trim()) {
      params = params.set('search', search.trim());
    }

    if (category.trim()) {
      params = params.set('category', category.trim());
    }

    return this.http.get<
      StudentLibraryApiResponse<StudentLibraryBook>
    >(`${this.API}/books`, {
      ...this.options,
      params
    });
  }

  // ======================================
  // SEND BOOK REQUEST
  // ======================================

  sendBookRequest(
    bookId: number
  ): Observable<StudentLibraryApiResponse<StudentBookRequest>> {

    return this.http.post<
      StudentLibraryApiResponse<StudentBookRequest>
    >(
      `${this.API}/requests`,
      { bookId },
      this.options
    );
  }

  // ======================================
  // GET MY BOOK REQUESTS
  // ======================================

  getMyRequests():
    Observable<StudentLibraryApiResponse<StudentBookRequest>> {

    return this.http.get<
      StudentLibraryApiResponse<StudentBookRequest>
    >(`${this.API}/requests`, this.options);
  }

  // ======================================
  // GET MY ISSUED BOOKS
  // ======================================

  getMyIssuedBooks():
    Observable<StudentLibraryApiResponse<StudentIssuedBook>> {

    return this.http.get<
      StudentLibraryApiResponse<StudentIssuedBook>
    >(`${this.API}/issued-books`, this.options);
  }

  // ======================================
  // REQUEST BOOK RETURN
  // ======================================

  requestReturn(
    issuedBookId: number
  ): Observable<StudentLibraryApiResponse<StudentIssuedBook>> {

    return this.http.patch<
      StudentLibraryApiResponse<StudentIssuedBook>
    >(
      `${this.API}/issued-books/${issuedBookId}/return-request`,
      {},
      this.options
    );
  }

  // ======================================
  // GET ISSUE / RETURN HISTORY
  // ======================================

  getMyHistory():
    Observable<StudentLibraryApiResponse<StudentLibraryHistory>> {

    return this.http.get<
      StudentLibraryApiResponse<StudentLibraryHistory>
    >(`${this.API}/history`, this.options);
  }

  // ======================================
  // GET NOTIFICATIONS
  // ======================================

  getNotifications():
    Observable<StudentLibraryApiResponse<StudentLibraryNotification>> {

    return this.http.get<
      StudentLibraryApiResponse<StudentLibraryNotification>
    >(`${this.API}/notifications`, this.options);
  }

  // ======================================
  // MARK NOTIFICATION AS READ
  // ======================================

  markNotificationRead(
    notificationId: number
  ): Observable<StudentLibraryApiResponse<never>> {

    return this.http.patch<
      StudentLibraryApiResponse<never>
    >(
      `${this.API}/notifications/${notificationId}/read`,
      {},
      this.options
    );
  }
}
