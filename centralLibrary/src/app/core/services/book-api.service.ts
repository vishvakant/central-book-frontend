
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../environments/environment';

import {
  LibraryBook,
  NewBook
} from './library-demo.service';

interface ApiBook {
  id: number;
  title: string;
  author: string;
  category: string;
  isbn: string;
  totalCopies: number;
  availableCopies: number;
  cover: string | null;
  description?: string | null;
  createdAt?: string;
  updatedAt?: string;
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

interface ApiMessageResponse {
  success: boolean;
  message: string;
}

@Injectable({
  providedIn: 'root'
})
export class BookApiService {
  private readonly apiUrl = `${environment.apiUrl}/books`;

  constructor(private http: HttpClient) {}

  private getHeaders(): HttpHeaders {
    const token = localStorage.getItem('authToken');

    return new HttpHeaders({
      Authorization: `Bearer ${token || ''}`,
      'Content-Type': 'application/json'
    });
  }

  private mapBook(book: ApiBook): LibraryBook {
    return {
      id: book.id,
      title: book.title,
      author: book.author,
      category: book.category || '',
      isbn: book.isbn || '',
      totalCopies: Number(book.totalCopies),
      availableCopies: Number(book.availableCopies),
      cover: book.cover || '📚'
    };
  }

  // GET ALL BOOKS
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

  // ADD BOOK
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

  // UPDATE BOOK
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

  // DELETE BOOK
  deleteBook(id: number): Observable<void> {
    return this.http.delete<ApiMessageResponse>(
      `${this.apiUrl}/${id}`,
      { headers: this.getHeaders() }
    ).pipe(
      map(() => undefined)
    );
  }
}
