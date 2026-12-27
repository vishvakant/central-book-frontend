
import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';

import { environment } from '../environments/environment';

import {
  LibraryStudent,
  NewStudent
} from './library-demo.service';

// ==========================================
// API STUDENT INTERFACE
// ==========================================

interface ApiStudent {
  id: number;
  studentName: string;
  mobileNumber?: string | null;
  email?: string | null;
  department?: string | null;
  studentClass?: string | null;
  rollNumber?: string | null;
  photo?: string | null;
}

// ==========================================
// API RESPONSE INTERFACE
// ==========================================

interface ApiResponse<T> {
  success: boolean;
  message?: string;
  data?: T;
  student?: T;
  students?: T[];
}

// ==========================================
// STUDENT IMPORT INTERFACES
// ==========================================

export interface StudentImportError {
  row: number;
  message: string;
}

export interface StudentImportResults {
  total: number;
  added: number;
  updated: number;
  skipped: number;
  failed: number;
  errors: StudentImportError[];
}

export interface ImportResponse {
  success: boolean;
  message: string;
  results: StudentImportResults;
}

// ==========================================
// STUDENT API SERVICE
// ==========================================

@Injectable({
  providedIn: 'root'
})
export class StudentApiService {

  private readonly apiUrl =
    `${environment.apiUrl}/students`;

  constructor(private http: HttpClient) {}

  // ==========================================
  // AUTHENTICATION HEADERS
  // ==========================================

  private getHeaders(): HttpHeaders {

    const token = localStorage.getItem('authToken');

    let headers = new HttpHeaders({
      'Content-Type': 'application/json'
    });

    if (token) {
      headers = headers.set(
        'Authorization',
        `Bearer ${token}`
      );
    }

    return headers;
  }

  // ==========================================
  // MAP API STUDENT TO FRONTEND STUDENT
  // ==========================================

  private mapStudent(
    student: ApiStudent
  ): LibraryStudent {

    return {
      id: student.id,
      studentName: student.studentName || '',
      mobileNumber: student.mobileNumber || '',
      email: student.email || '',
      department: student.department || '',
      studentClass: student.studentClass || '',
      rollNumber: student.rollNumber || '',
      photo: student.photo || ''
    } as LibraryStudent;
  }

  // ==========================================
  // GET ALL STUDENTS
  // ==========================================

  getStudents(): Observable<LibraryStudent[]> {

    return this.http.get<any>(
      this.apiUrl,
      {
        headers: this.getHeaders()
      }
    ).pipe(

      map(response => {

        const students: ApiStudent[] =
          Array.isArray(response)
            ? response
            : response?.students ||
              response?.data ||
              [];

        return students.map(student =>
          this.mapStudent(student)
        );

      })

    );
  }

  // ==========================================
  // GET SINGLE STUDENT
  // ==========================================

  getStudentById(
    id: number
  ): Observable<LibraryStudent> {

    return this.http.get<any>(
      `${this.apiUrl}/${id}`,
      {
        headers: this.getHeaders()
      }
    ).pipe(

      map(response => {

        const student: ApiStudent =
          response?.student ||
          response?.data ||
          response;

        return this.mapStudent(student);

      })

    );
  }

  // ==========================================
  // ADD NEW STUDENT
  // ==========================================

  addStudent(
    student: NewStudent
  ): Observable<LibraryStudent> {

    return this.http.post<any>(
      this.apiUrl,
      student,
      {
        headers: this.getHeaders()
      }
    ).pipe(

      map(response => {

        const savedStudent: ApiStudent =
          response?.student ||
          response?.data ||
          response;

        return this.mapStudent(savedStudent);

      })

    );
  }

  // ==========================================
  // UPDATE STUDENT
  // ==========================================

  updateStudent(
    id: number,
    student: Partial<NewStudent>
  ): Observable<LibraryStudent> {

    return this.http.put<any>(
      `${this.apiUrl}/${id}`,
      student,
      {
        headers: this.getHeaders()
      }
    ).pipe(

      map(response => {

        const updatedStudent: ApiStudent =
          response?.student ||
          response?.data ||
          response;

        return this.mapStudent(updatedStudent);

      })

    );
  }

  // ==========================================
  // DELETE STUDENT
  // ==========================================

  deleteStudent(
    id: number
  ): Observable<any> {

    return this.http.delete(
      `${this.apiUrl}/${id}`,
      {
        headers: this.getHeaders()
      }
    );
  }

  // ==========================================
  // BULK IMPORT STUDENTS FROM EXCEL
  // ==========================================

  importStudents(
    students: Partial<NewStudent>[]
  ): Observable<ImportResponse> {

    return this.http.post<any>(
      `${this.apiUrl}/bulk-import`,
      {
        students
      },
      {
        headers: this.getHeaders()
      }
    ).pipe(

      map(response => {

        const result = response?.results || {};

        const normalizedResults: StudentImportResults = {

          total: Number(result.total ?? 0),

          added: Number(result.added ?? 0),

          updated: Number(result.updated ?? 0),

          skipped: Number(result.skipped ?? 0),

          failed: Number(result.failed ?? 0),

          errors: Array.isArray(result.errors)
            ? result.errors.map((error: any) => ({

                row: Number(error?.row ?? 0),

                message: String(
                  error?.message ||
                  'Unknown import error'
                )

              }))
            : []

        };

        return {

          success: Boolean(response?.success),

          message:
            response?.message ||
            'Student import completed',

          results: normalizedResults

        };

      })

    );
  }

}
