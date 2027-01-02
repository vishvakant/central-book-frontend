
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../environments/environment';

import {
  LibraryBook,
  NewBook,
  BookRequest,
  IssuedBook
} from './library-demo.service';

// ======================================
// API INTERFACES
// ======================================

interface ApiBook {
  id: number;
  title: string;
  author: string | null;
  category: string | null;
  isbn: string | null;
  totalCopies: number;
  availableCopies: number;
  cover: string | null;
  description?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

interface ApiStudent {
  id: number;
  studentName?: string;
  name?: string;
  mobileNumber?: string;
  email?: string;
  department?: string;
  studentClass?: string;
}

interface ApiBookRequest {
  id: number;
  studentId: number;
  bookId: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'ISSUED';
  requestDate: string;
  updatedAt: string;
  student: ApiStudent;
  book: ApiBook;
}

interface ApiIssuedBook {
  id: number;
  studentId: number;
  bookId: number;
  issueDate: string;
  dueDate: string;
  returnDate: string | null;
  status: 'ISSUED' | 'RETURN_REQUESTED' | 'RETURNED' | 'OVERDUE';
  student: ApiStudent;
  book: ApiBook;
}

interface BooksResponse {
  success: boolean;
  count: number;
  books: ApiBook[];
}

interface BookResponse {
  success: boolean;
  message: string;
  book: ApiBook;
}

interface RequestsResponse {
  success: boolean;
  count: number;
  requests: ApiBookRequest[];
}

interface RequestResponse {
  success: boolean;
  message: string;
  request: ApiBookRequest;
}

interface IssuedBooksResponse {
  success: boolean;
  count: number;
  issuedBooks: ApiIssuedBook[];
}

interface IssuedBookResponse {
  success: boolean;
  message: string;
  issuedBook: ApiIssuedBook;
}

interface ApiMessageResponse {
  success: boolean;
  message: string;
}

// ======================================
// BOOK API SERVICE
// ======================================

@Injectable({
  providedIn: 'root'
})
export class BookApiService {

  private readonly apiUrl = `${environment.apiUrl}/books`;

  constructor(private http: HttpClient) {}

  // ======================================
  // AUTHENTICATION HEADERS
  // ======================================

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('authToken');

    return new HttpHeaders({
      Authorization: `Bearer ${token || ''}`,
      'Content-Type': 'application/json'
    });
  }

  // ======================================
  // MAP BOOK
  // ======================================

  private mapBook(book: ApiBook): LibraryBook {
    return {
      id: book.id,
      title: book.title,
      author: book.author || '',
      category: book.category || '',
      isbn: book.isbn || '',
      totalCopies: Number(book.totalCopies),
      availableCopies: Number(book.availableCopies),
      cover: book.cover || '📚'
    };
  }

  // ======================================
  // MAP BACKEND REQUEST TO DASHBOARD MODEL
  // ======================================

  private mapRequest(request: ApiBookRequest): BookRequest {

    const student = request.student;
    const book = request.book;

    const status: BookRequest['status'] =
      request.status === 'PENDING'
        ? 'Pending'
        : request.status === 'REJECTED'
          ? 'Rejected'
          : request.status === 'ISSUED'
            ? 'Issued'
            : 'Approved';

    return {
      id: request.id,
      studentName:
        student?.studentName ||
        student?.name ||
        'Unknown Student',
      mobileNumber: student?.mobileNumber || '',
      bookId: request.bookId,
      bookTitle: book?.title || 'Unknown Book',
      requestDate: request.requestDate,
      status
    };
  }

  // ======================================
  // MAP BACKEND ISSUED BOOK
  // ======================================

  private mapIssuedBook(item: ApiIssuedBook): IssuedBook {

    const status: IssuedBook['status'] =
      item.status === 'RETURN_REQUESTED'
        ? 'Return Requested'
        : item.status === 'RETURNED'
          ? 'Returned'
          : item.status === 'OVERDUE'
            ? 'Overdue'
            : 'Issued';

    return {
      id: item.id,
      studentName:
        item.student?.studentName ||
        item.student?.name ||
        'Unknown Student',
      mobileNumber: item.student?.mobileNumber || '',
      bookId: item.bookId,
      bookTitle: item.book?.title || 'Unknown Book',
      issueDate: item.issueDate,
      returnDate: item.returnDate || item.dueDate,
      status
    };
  }

  // ======================================
  // GET ALL BOOKS
  // ======================================

  getBooks(search = ''): Observable<LibraryBook[]> {

    let params = new HttpParams();

    if (search.trim()) {
      params = params.set('search', search.trim());
    }

    return this.http.get<BooksResponse>(this.apiUrl, {
      headers: this.getHeaders(),
      params
    }).pipe(
      map(response =>
        (response.books || []).map(book => this.mapBook(book))
      )
    );
  }

  // ======================================
  // ADD BOOK
  // ======================================

  addBook(book: NewBook): Observable<LibraryBook> {

    return this.http.post<BookResponse>(
      this.apiUrl,
      {
        ...book,
        totalCopies: Number(book.totalCopies),
        availableCopies: Number(book.availableCopies)
      },
      { headers: this.getHeaders() }
    ).pipe(
      map(response => this.mapBook(response.book))
    );
  }

  // ======================================
  // UPDATE BOOK
  // ======================================

  updateBook(
    id: number,
    book: Partial<NewBook>
  ): Observable<LibraryBook> {

    return this.http.put<BookResponse>(
      `${this.apiUrl}/${id}`,
      {
        ...book,
        totalCopies: book.totalCopies !== undefined
          ? Number(book.totalCopies)
          : undefined,
        availableCopies: book.availableCopies !== undefined
          ? Number(book.availableCopies)
          : undefined
      },
      { headers: this.getHeaders() }
    ).pipe(
      map(response => this.mapBook(response.book))
    );
  }

  // ======================================
  // DELETE BOOK
  // ======================================

  deleteBook(id: number): Observable<void> {

    return this.http.delete<ApiMessageResponse>(
      `${this.apiUrl}/${id}`,
      { headers: this.getHeaders() }
    ).pipe(
      map(() => undefined)
    );
  }

  // ======================================
  // GET ALL STUDENT BOOK REQUESTS
  // ======================================

  getBookRequests(): Observable<BookRequest[]> {

    return this.http.get<RequestsResponse>(
      `${this.apiUrl}/requests`,
      { headers: this.getHeaders() }
    ).pipe(
      map(response =>
        (response.requests || []).map(request =>
          this.mapRequest(request)
        )
      )
    );
  }

  // ======================================
  // APPROVE AND ISSUE BOOK REQUEST
  // ======================================

  approveBookRequest(id: number): Observable<RequestResponse> {

    return this.http.post<RequestResponse>(
      `${this.apiUrl}/requests/${id}/approve`,
      {},
      { headers: this.getHeaders() }
    );
  }

  // ======================================
  // REJECT BOOK REQUEST
  // ======================================

  rejectBookRequest(id: number): Observable<RequestResponse> {

    return this.http.post<RequestResponse>(
      `${this.apiUrl}/requests/${id}/reject`,
      {},
      { headers: this.getHeaders() }
    );
  }

  // ======================================
  // GET ALL ISSUED BOOKS
  // ======================================

  getIssuedBooks(): Observable<IssuedBook[]> {

    return this.http.get<IssuedBooksResponse>(
      `${this.apiUrl}/issued-books`,
      { headers: this.getHeaders() }
    ).pipe(
      map(response =>
        (response.issuedBooks || []).map(item =>
          this.mapIssuedBook(item)
        )
      )
    );
  }

  // ======================================
  // APPROVE STUDENT BOOK RETURN REQUEST
  // ======================================

  approveBookReturn(id: number): Observable<IssuedBook> {

    return this.http.patch<IssuedBookResponse>(
      `${this.apiUrl}/issued-books/${id}/return-approve`,
      {},
      { headers: this.getHeaders() }
    ).pipe(
      map(response =>
        this.mapIssuedBook(response.issuedBook)
      )
    );
  }

}
