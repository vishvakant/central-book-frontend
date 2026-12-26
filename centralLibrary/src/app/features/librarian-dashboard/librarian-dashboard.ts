
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import readXlsxFile from 'read-excel-file/browser';
import { firstValueFrom, timeout } from 'rxjs';

import {
  LibraryDemoService,
  LibraryBook,
  NewBook,
  LibraryStudent,
  NewStudent,
  BookRequest,
  IssuedBook,
  LibraryNotification
} from '../../core/services/library-demo.service';

import { BookApiService } from '../../core/services/book-api.service';

@Component({
  selector: 'app-librarian-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './librarian-dashboard.html',
  styleUrl: './librarian-dashboard.css'
})
export class LibrarianDashboard implements OnInit {
  librarianName = 'Librarian';

  activePage = 'Dashboard';
  searchText = '';
  message = '';
  messageType: 'success' | 'error' = 'success';

  importing = false;
  loadingBooks = false;
  savingBook = false;

  menuItems = [
    'Dashboard',
    'Manage Books',
    'Manage Students',
    'Book Requests',
    'Issue Books',
    'Return Books',
    'Overdue Books',
    'Student History',
    'Reports'
  ];

  books: LibraryBook[] = [];
  students: LibraryStudent[] = [];
  requests: BookRequest[] = [];
  issuedBooks: IssuedBook[] = [];
  history: IssuedBook[] = [];
  notifications: LibraryNotification[] = [];

  showBookForm = false;
  showStudentForm = false;

  editingBookId: number | null = null;
  editingStudentId: number | null = null;

  emptyBook: NewBook = {
    title: '',
    author: '',
    category: '',
    isbn: '',
    totalCopies: 1,
    availableCopies: 1,
    cover: '📚'
  };

  emptyStudent: NewStudent = {
    studentName: '',
    mobileNumber: '',
    email: '',
    department: '',
    studentClass: ''
  };

  newBook: NewBook = { ...this.emptyBook };
  newStudent: NewStudent = { ...this.emptyStudent };

  constructor(
    private libraryService: LibraryDemoService,
    private bookApi: BookApiService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.refreshAll();
  }

  // ---------------- REFRESH DATA ----------------

  refreshAll(): void {
    this.refreshBooks();

    this.students = this.libraryService.getStudents();
    this.requests = this.libraryService.getRequests();
    this.issuedBooks = this.libraryService.getIssuedBooks();
    this.history = this.libraryService.getHistory();
    this.notifications = this.libraryService.getNotifications();
  }

  refreshBooks(): void {
    this.loadingBooks = true;

    this.bookApi.getBooks().subscribe({
      next: books => {
        this.books = books;
        this.loadingBooks = false;
      },
      error: error => {
        console.error('Get books error:', error);
        this.loadingBooks = false;

        this.showMessage(
          error.error?.message ||
          'Unable to load books from database. Please login again if your session expired.',
          'error'
        );
      }
    });
  }

  refreshRequests(): void {
    this.requests = this.libraryService.getRequests();
    this.issuedBooks = this.libraryService.getIssuedBooks();
    this.history = this.libraryService.getHistory();
    this.notifications = this.libraryService.getNotifications();
  }

  // ---------------- DASHBOARD STATISTICS ----------------

  get totalBookTitles(): number {
    return this.books.length;
  }

  get totalAvailableCopies(): number {
    return this.books.reduce(
      (total, book) => total + Number(book.availableCopies || 0),
      0
    );
  }

  get totalBookCopies(): number {
    return this.books.reduce(
      (total, book) => total + Number(book.totalCopies || 0),
      0
    );
  }

  get totalIssuedBooks(): number {
    return this.issuedBooks.filter(item =>
      ['Issued', 'Overdue', 'Return Requested'].includes(item.status)
    ).length;
  }

  get returnRequests(): IssuedBook[] {
    return this.issuedBooks.filter(
      item => item.status === 'Return Requested'
    );
  }

  get overdueBooks(): IssuedBook[] {
    return this.issuedBooks.filter(
      item =>
        item.status !== 'Returned' &&
        this.daysLeft(item.returnDate) < 0
    );
  }

  get dueSoonBooks(): IssuedBook[] {
    return this.issuedBooks.filter(item => {
      const days = this.daysLeft(item.returnDate);
      return item.status !== 'Returned' && days >= 0 && days <= 10;
    });
  }

  get dueSoonCount(): number {
    return this.dueSoonBooks.length;
  }

  get stats() {
    return [
      {
        title: 'Total Book Copies',
        value: this.totalBookCopies,
        icon: '📚'
      },
      {
        title: 'Registered Students',
        value: this.students.length,
        icon: '🎓'
      },
      {
        title: 'Books Issued',
        value: this.totalIssuedBooks,
        icon: '📤'
      },
      {
        title: 'Overdue Books',
        value: this.overdueBooks.length,
        icon: '⚠️'
      }
    ];
  }

  // ---------------- NAVIGATION ----------------

  selectPage(page: string): void {
    this.activePage = page;
    this.searchText = '';
    this.showBookForm = false;
    this.showStudentForm = false;

    if (page === 'Book Requests') {
      this.refreshRequests();
    } else if (
      page === 'Manage Books' ||
      page === 'Dashboard' ||
      page === 'Reports'
    ) {
      this.refreshBooks();
      this.refreshRequests();
    } else {
      this.refreshAll();
    }
  }

  backToDashboard(): void {
    this.selectPage('Dashboard');
  }

  logout(): void {
    localStorage.removeItem('authToken');
    localStorage.removeItem('userRole');
    localStorage.removeItem('librarianDetails');

    this.router.navigate(['/librarian/login']);
  }

  showMessage(
    text: string,
    type: 'success' | 'error' = 'success'
  ): void {
    this.message = text;
    this.messageType = type;
  }

  // ---------------- DATE CALCULATION ----------------

  daysLeft(returnDate: string): number {
    if (!returnDate) return 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dueDate = new Date(returnDate);
    dueDate.setHours(0, 0, 0, 0);

    if (Number.isNaN(dueDate.getTime())) return 0;

    return Math.ceil(
      (dueDate.getTime() - today.getTime()) /
      (1000 * 60 * 60 * 24)
    );
  }

  // ---------------- SEARCH ----------------

  get filteredBooks(): LibraryBook[] {
    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.books;

    return this.books.filter(book =>
      [
        book.title,
        book.author,
        book.category,
        book.isbn
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );
  }

  get filteredStudents(): LibraryStudent[] {
    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.students;

    return this.students.filter(student =>
      [
        student.studentName,
        student.mobileNumber,
        student.email,
        student.department,
        student.studentClass
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );
  }

  get filteredRequests(): BookRequest[] {
    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.requests;

    return this.requests.filter(item =>
      [
        item.studentName,
        item.mobileNumber,
        item.bookTitle,
        item.status,
        item.requestDate
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );
  }

  get filteredIssuedBooks(): IssuedBook[] {
    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.issuedBooks;

    return this.issuedBooks.filter(item =>
      [
        item.studentName,
        item.mobileNumber,
        item.bookTitle,
        item.status,
        item.issueDate,
        item.returnDate
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );
  }

  // ---------------- BOOK MANAGEMENT ----------------

  openAddBook(): void {
    this.editingBookId = null;
    this.newBook = { ...this.emptyBook };
    this.showBookForm = true;
  }

  editBook(book: LibraryBook): void {
    this.editingBookId = book.id;

    this.newBook = {
      title: book.title,
      author: book.author,
      category: book.category,
      isbn: book.isbn || '',
      totalCopies: book.totalCopies,
      availableCopies: book.availableCopies,
      cover: book.cover || '📚'
    };

    this.showBookForm = true;
  }

  saveBook(): void {
    if (this.savingBook) return;

    const title = this.newBook.title.trim();
    const author = this.newBook.author.trim();
    const category = this.newBook.category.trim();
    const isbn = this.newBook.isbn.trim();

    if (!title || !author || !category || !isbn) {
      this.showMessage(
        'Please enter book title, author, category and ISBN.',
        'error'
      );
      return;
    }

    const total = Number(this.newBook.totalCopies);
    const available = Number(this.newBook.availableCopies);

    if (
      !Number.isInteger(total) ||
      total < 1 ||
      !Number.isInteger(available) ||
      available < 0 ||
      available > total
    ) {
      this.showMessage(
        'Enter valid whole numbers for total and available copies. Available copies cannot exceed total copies.',
        'error'
      );
      return;
    }

    const bookData: NewBook = {
      ...this.newBook,
      title,
      author,
      category,
      isbn,
      totalCopies: total,
      availableCopies: available
    };

    this.savingBook = true;

    const request = this.editingBookId !== null
      ? this.bookApi.updateBook(this.editingBookId, bookData)
      : this.bookApi.addBook(bookData);

    request.subscribe({
      next: savedBook => {
        const isEditing = this.editingBookId !== null;

        if (isEditing) {
          this.books = this.books.map(book =>
            book.id === savedBook.id ? savedBook : book
          );
        } else {
          this.books = [savedBook, ...this.books];
        }

        this.showBookForm = false;
        this.editingBookId = null;
        this.newBook = { ...this.emptyBook };
        this.savingBook = false;

        this.showMessage(
          isEditing
            ? 'Book updated successfully in database.'
            : 'Book added successfully to database.'
        );

        this.refreshBooks();
      },
      error: error => {
        console.error('Save book error:', error);
        this.savingBook = false;

        this.showMessage(
          error.error?.message ||
          'Unable to save book. Please try again.',
          'error'
        );
      }
    });
  }

  deleteBook(id: number): void {
    if (!confirm('Are you sure you want to delete this book?')) {
      return;
    }

    this.bookApi.deleteBook(id).subscribe({
      next: () => {
        this.books = this.books.filter(book => book.id !== id);
        this.showMessage('Book deleted successfully from database.');
        this.refreshBooks();
      },
      error: error => {
        console.error('Delete book error:', error);

        this.showMessage(
          error.error?.message || 'Unable to delete book.',
          'error'
        );
      }
    });
  }

  // ---------------- STUDENT MANAGEMENT ----------------

  openAddStudent(): void {
    this.editingStudentId = null;
    this.newStudent = { ...this.emptyStudent };
    this.showStudentForm = true;
  }

  editStudent(student: LibraryStudent): void {
    this.editingStudentId = student.id;

    this.newStudent = {
      studentName: student.studentName,
      mobileNumber: student.mobileNumber,
      email: student.email || '',
      department: student.department || '',
      studentClass: student.studentClass || ''
    };

    this.showStudentForm = true;
  }

  saveStudent(): void {
    const name = this.newStudent.studentName.trim();
    const mobile = this.newStudent.mobileNumber.trim();

    if (!name || !/^\d{10}$/.test(mobile)) {
      this.showMessage(
        'Enter student name and a valid 10-digit mobile number.',
        'error'
      );
      return;
    }

    const studentData: NewStudent = {
      ...this.newStudent,
      studentName: name,
      mobileNumber: mobile
    };

    if (this.editingStudentId !== null) {
      this.libraryService.updateStudent(
        this.editingStudentId,
        studentData
      );
      this.showMessage('Student details updated successfully.');
    } else {
      this.libraryService.addStudent(studentData);
      this.showMessage('Student added successfully.');
    }

    this.showStudentForm = false;
    this.editingStudentId = null;
    this.newStudent = { ...this.emptyStudent };
    this.refreshAll();
  }

  deleteStudent(id: number): void {
    if (!confirm('Are you sure you want to delete this student?')) {
      return;
    }

    this.libraryService.deleteStudent(id);
    this.refreshAll();
    this.showMessage('Student deleted successfully.');
  }

  // ---------------- EXCEL IMPORT HELPERS ----------------

  private async readExcel(file: File): Promise<unknown[][]> {
    const rows = await readXlsxFile(file);
    return rows as unknown as unknown[][];
  }

  private cell(row: unknown[], index: number): string {
    return String(row[index] ?? '').trim();
  }

  // ---------------- BOOK EXCEL IMPORT ----------------

  async importBooksExcel(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file || this.importing) return;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      this.showMessage('Please select an .xlsx Excel file.', 'error');
      input.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.showMessage('Excel file must be smaller than 5 MB.', 'error');
      input.value = '';
      return;
    }

    this.importing = true;

    let added = 0;
    let updated = 0;
    let skipped = 0;

    try {
      const rows = await this.readExcel(file);

      if (rows.length < 2) {
        this.showMessage('Excel file has no book records.', 'error');
        return;
      }

      const headers = rows[0].map(value =>
        String(value ?? '').trim().toLowerCase()
      );

      const titleIndex = headers.indexOf('title');
      const authorIndex = headers.indexOf('author');
      const categoryIndex = headers.indexOf('category');
      const isbnIndex = headers.indexOf('isbn');
      const totalIndex = headers.indexOf('total copies');
      const availableIndex = headers.indexOf('available copies');

      if (
        titleIndex < 0 ||
        authorIndex < 0 ||
        categoryIndex < 0 ||
        isbnIndex < 0 ||
        totalIndex < 0
      ) {
        this.showMessage(
          'Required columns: Title, Author, Category, ISBN and Total Copies.',
          'error'
        );
        return;
      }

      const dataRows = rows.slice(1).filter(row =>
        row.some(value => String(value ?? '').trim() !== '')
      );

      for (let i = 0; i < dataRows.length; i++) {
        const row = dataRows[i];

        this.showMessage(
          `Importing book ${i + 1} of ${dataRows.length}...`
        );

        const title = this.cell(row, titleIndex);
        const author = this.cell(row, authorIndex);
        const category = this.cell(row, categoryIndex);
        const isbn = this.cell(row, isbnIndex);

        const total = Number(row[totalIndex]);

        const available = availableIndex >= 0
          ? Number(row[availableIndex])
          : total;

        if (
          !title ||
          !author ||
          !category ||
          !isbn ||
          !Number.isInteger(total) ||
          total < 1 ||
          !Number.isInteger(available) ||
          available < 0 ||
          available > total
        ) {
          skipped++;
          continue;
        }

        const bookData: NewBook = {
          title,
          author,
          category,
          isbn,
          totalCopies: total,
          availableCopies: available,
          cover: '📚'
        };

        const existing = this.books.find(book =>
          String(book.isbn || '').trim() === isbn
        );

        try {
          const request = existing
            ? this.bookApi.updateBook(existing.id, bookData)
            : this.bookApi.addBook(bookData);

          await firstValueFrom(
            request.pipe(timeout(15000))
          );

          if (existing) {
            updated++;
          } else {
            added++;
          }
        } catch (error) {
          console.error(`Failed to import Excel row ${i + 2}:`, error);
          skipped++;
        }
      }

      this.showMessage('Refreshing imported books...');

      this.books = await firstValueFrom(
        this.bookApi.getBooks().pipe(timeout(15000))
      );

      this.showMessage(
        `Excel import complete: ${added} added, ${updated} updated, ${skipped} skipped.`,
        skipped > 0 ? 'error' : 'success'
      );

    } catch (error) {
      console.error('Excel import error:', error);

      this.showMessage(
        'Excel import failed. Check your file and backend connection.',
        'error'
      );

    } finally {
      this.importing = false;
      input.value = '';
    }
  }

  // ---------------- STUDENT EXCEL IMPORT ----------------

  async importStudentsExcel(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file || this.importing) return;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      this.showMessage('Please select an .xlsx Excel file.', 'error');
      input.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.showMessage('Excel file must be smaller than 5 MB.', 'error');
      input.value = '';
      return;
    }

    this.importing = true;

    let added = 0;
    let updated = 0;
    let skipped = 0;

    try {
      const rows = await this.readExcel(file);

      if (rows.length < 2) {
        this.showMessage('Excel file has no student records.', 'error');
        return;
      }

      const headers = rows[0].map(value =>
        String(value ?? '').trim().toLowerCase()
      );

      const nameIndex = headers.indexOf('student name');
      const mobileIndex = headers.indexOf('mobile number');
      const emailIndex = headers.indexOf('email');
      const departmentIndex = headers.indexOf('department');
      const classIndex = headers.indexOf('class');

      if (nameIndex < 0 || mobileIndex < 0) {
        this.showMessage(
          'Required columns: Student Name and Mobile Number.',
          'error'
        );
        return;
      }

      for (const row of rows.slice(1)) {
        const studentName = this.cell(row, nameIndex);
        const mobileNumber = this.cell(row, mobileIndex);

        const email = emailIndex >= 0
          ? this.cell(row, emailIndex)
          : '';

        const department = departmentIndex >= 0
          ? this.cell(row, departmentIndex)
          : '';

        const studentClass = classIndex >= 0
          ? this.cell(row, classIndex)
          : '';

        if (!studentName || !/^\d{10}$/.test(mobileNumber)) {
          skipped++;
          continue;
        }

        const existing = this.students.find(student =>
          student.mobileNumber === mobileNumber
        );

        const studentData: NewStudent = {
          studentName,
          mobileNumber,
          email,
          department,
          studentClass
        };

        if (existing) {
          this.libraryService.updateStudent(
            existing.id,
            studentData
          );
          updated++;
        } else {
          this.libraryService.addStudent(studentData);
          added++;
        }
      }

      this.refreshAll();

      this.showMessage(
        `Student Excel import complete: ${added} added, ${updated} updated, ${skipped} skipped.`,
        skipped > 0 ? 'error' : 'success'
      );

    } catch (error) {
      console.error('Student Excel import error:', error);
      this.showMessage('Unable to read the Excel file.', 'error');

    } finally {
      this.importing = false;
      input.value = '';
    }
  }

  // ---------------- BOOK REQUESTS ----------------

  approveRequest(id: number): void {
    this.libraryService.approveRequest(id);
    this.refreshRequests();
    this.showMessage('Book request approved and issued.');
  }

  rejectRequest(id: number): void {
    this.libraryService.rejectRequest(id);
    this.refreshRequests();
    this.showMessage('Book request rejected.');
import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import readXlsxFile from 'read-excel-file/browser';
import { firstValueFrom, timeout } from 'rxjs';

import {
  LibraryDemoService,
  LibraryBook,
  NewBook,
  LibraryStudent,
  NewStudent,
  BookRequest,
  IssuedBook,
  LibraryNotification
} from '../../core/services/library-demo.service';

import { BookApiService } from '../../core/services/book-api.service';

@Component({
  selector: 'app-librarian-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './librarian-dashboard.html',
  styleUrl: './librarian-dashboard.css'
})
export class LibrarianDashboard implements OnInit {
  librarianName = 'Librarian';

  activePage = 'Dashboard';
  searchText = '';
  message = '';
  messageType: 'success' | 'error' = 'success';

  importing = false;
  loadingBooks = false;
  savingBook = false;

  menuItems = [
    'Dashboard',
    'Manage Books',
    'Manage Students',
    'Book Requests',
    'Issue Books',
    'Return Books',
    'Overdue Books',
    'Student History',
    'Reports'
  ];

  books: LibraryBook[] = [];
  students: LibraryStudent[] = [];
  requests: BookRequest[] = [];
  issuedBooks: IssuedBook[] = [];
  history: IssuedBook[] = [];
  notifications: LibraryNotification[] = [];

  showBookForm = false;
  showStudentForm = false;

  editingBookId: number | null = null;
  editingStudentId: number | null = null;

  emptyBook: NewBook = {
    title: '',
    author: '',
    category: '',
    isbn: '',
    totalCopies: 1,
    availableCopies: 1,
    cover: '📚'
  };

  emptyStudent: NewStudent = {
    studentName: '',
    mobileNumber: '',
    email: '',
    department: '',
    studentClass: ''
  };

  newBook: NewBook = { ...this.emptyBook };
  newStudent: NewStudent = { ...this.emptyStudent };

  constructor(
    private libraryService: LibraryDemoService,
    private bookApi: BookApiService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.refreshAll();
  }

  // ---------------- REFRESH DATA ----------------

  refreshAll(): void {
    this.refreshBooks();

    this.students = this.libraryService.getStudents();
    this.requests = this.libraryService.getRequests();
    this.issuedBooks = this.libraryService.getIssuedBooks();
    this.history = this.libraryService.getHistory();
    this.notifications = this.libraryService.getNotifications();
  }

  refreshBooks(): void {
    this.loadingBooks = true;

    this.bookApi.getBooks().subscribe({
      next: books => {
        this.books = books;
        this.loadingBooks = false;
      },
      error: error => {
        console.error('Get books error:', error);
        this.loadingBooks = false;

        this.showMessage(
          error.error?.message ||
          'Unable to load books from database. Please login again if your session expired.',
          'error'
        );
      }
    });
  }

  refreshRequests(): void {
    this.requests = this.libraryService.getRequests();
    this.issuedBooks = this.libraryService.getIssuedBooks();
    this.history = this.libraryService.getHistory();
    this.notifications = this.libraryService.getNotifications();
  }

  // ---------------- DASHBOARD STATISTICS ----------------

  get totalBookTitles(): number {
    return this.books.length;
  }

  get totalAvailableCopies(): number {
    return this.books.reduce(
      (total, book) => total + Number(book.availableCopies || 0),
      0
    );
  }

  get totalBookCopies(): number {
    return this.books.reduce(
      (total, book) => total + Number(book.totalCopies || 0),
      0
    );
  }

  get totalIssuedBooks(): number {
    return this.issuedBooks.filter(item =>
      ['Issued', 'Overdue', 'Return Requested'].includes(item.status)
    ).length;
  }

  get returnRequests(): IssuedBook[] {
    return this.issuedBooks.filter(
      item => item.status === 'Return Requested'
    );
  }

  get overdueBooks(): IssuedBook[] {
    return this.issuedBooks.filter(
      item =>
        item.status !== 'Returned' &&
        this.daysLeft(item.returnDate) < 0
    );
  }

  get dueSoonBooks(): IssuedBook[] {
    return this.issuedBooks.filter(item => {
      const days = this.daysLeft(item.returnDate);
      return item.status !== 'Returned' && days >= 0 && days <= 10;
    });
  }

  get dueSoonCount(): number {
    return this.dueSoonBooks.length;
  }

  get stats() {
    return [
      {
        title: 'Total Book Copies',
        value: this.totalBookCopies,
        icon: '📚'
      },
      {
        title: 'Registered Students',
        value: this.students.length,
        icon: '🎓'
      },
      {
        title: 'Books Issued',
        value: this.totalIssuedBooks,
        icon: '📤'
      },
      {
        title: 'Overdue Books',
        value: this.overdueBooks.length,
        icon: '⚠️'
      }
    ];
  }

  // ---------------- NAVIGATION ----------------

  selectPage(page: string): void {
    this.activePage = page;
    this.searchText = '';
    this.showBookForm = false;
    this.showStudentForm = false;

    if (page === 'Book Requests') {
      this.refreshRequests();
    } else if (
      page === 'Manage Books' ||
      page === 'Dashboard' ||
      page === 'Reports'
    ) {
      this.refreshBooks();
      this.refreshRequests();
    } else {
      this.refreshAll();
    }
  }

  backToDashboard(): void {
    this.selectPage('Dashboard');
  }

  logout(): void {
    localStorage.removeItem('authToken');
    localStorage.removeItem('userRole');
    localStorage.removeItem('librarianDetails');

    this.router.navigate(['/librarian/login']);
  }

  showMessage(
    text: string,
    type: 'success' | 'error' = 'success'
  ): void {
    this.message = text;
    this.messageType = type;
  }

  // ---------------- DATE CALCULATION ----------------

  daysLeft(returnDate: string): number {
    if (!returnDate) return 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dueDate = new Date(returnDate);
    dueDate.setHours(0, 0, 0, 0);

    if (Number.isNaN(dueDate.getTime())) return 0;

    return Math.ceil(
      (dueDate.getTime() - today.getTime()) /
      (1000 * 60 * 60 * 24)
    );
  }

  // ---------------- SEARCH ----------------

  get filteredBooks(): LibraryBook[] {
    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.books;

    return this.books.filter(book =>
      [
        book.title,
        book.author,
        book.category,
        book.isbn
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );
  }

  get filteredStudents(): LibraryStudent[] {
    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.students;

    return this.students.filter(student =>
      [
        student.studentName,
        student.mobileNumber,
        student.email,
        student.department,
        student.studentClass
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );
  }

  get filteredRequests(): BookRequest[] {
    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.requests;

    return this.requests.filter(item =>
      [
        item.studentName,
        item.mobileNumber,
        item.bookTitle,
        item.status,
        item.requestDate
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );
  }

  get filteredIssuedBooks(): IssuedBook[] {
    const query = this.searchText.trim().toLowerCase();

    if (!query) return this.issuedBooks;

    return this.issuedBooks.filter(item =>
      [
        item.studentName,
        item.mobileNumber,
        item.bookTitle,
        item.status,
        item.issueDate,
        item.returnDate
      ].some(value =>
        String(value ?? '').toLowerCase().includes(query)
      )
    );
  }

  // ---------------- BOOK MANAGEMENT ----------------

  openAddBook(): void {
    this.editingBookId = null;
    this.newBook = { ...this.emptyBook };
    this.showBookForm = true;
  }

  editBook(book: LibraryBook): void {
    this.editingBookId = book.id;

    this.newBook = {
      title: book.title,
      author: book.author,
      category: book.category,
      isbn: book.isbn || '',
      totalCopies: book.totalCopies,
      availableCopies: book.availableCopies,
      cover: book.cover || '📚'
    };

    this.showBookForm = true;
  }

  saveBook(): void {
    if (this.savingBook) return;

    const title = this.newBook.title.trim();
    const author = this.newBook.author.trim();
    const category = this.newBook.category.trim();
    const isbn = this.newBook.isbn.trim();

    if (!title || !author || !category || !isbn) {
      this.showMessage(
        'Please enter book title, author, category and ISBN.',
        'error'
      );
      return;
    }

    const total = Number(this.newBook.totalCopies);
    const available = Number(this.newBook.availableCopies);

    if (
      !Number.isInteger(total) ||
      total < 1 ||
      !Number.isInteger(available) ||
      available < 0 ||
      available > total
    ) {
      this.showMessage(
        'Enter valid whole numbers for total and available copies. Available copies cannot exceed total copies.',
        'error'
      );
      return;
    }

    const bookData: NewBook = {
      ...this.newBook,
      title,
      author,
      category,
      isbn,
      totalCopies: total,
      availableCopies: available
    };

    this.savingBook = true;

    const request = this.editingBookId !== null
      ? this.bookApi.updateBook(this.editingBookId, bookData)
      : this.bookApi.addBook(bookData);

    request.subscribe({
      next: savedBook => {
        const isEditing = this.editingBookId !== null;

        if (isEditing) {
          this.books = this.books.map(book =>
            book.id === savedBook.id ? savedBook : book
          );
        } else {
          this.books = [savedBook, ...this.books];
        }

        this.showBookForm = false;
        this.editingBookId = null;
        this.newBook = { ...this.emptyBook };
        this.savingBook = false;

        this.showMessage(
          isEditing
            ? 'Book updated successfully in database.'
            : 'Book added successfully to database.'
        );

        this.refreshBooks();
      },
      error: error => {
        console.error('Save book error:', error);
        this.savingBook = false;

        this.showMessage(
          error.error?.message ||
          'Unable to save book. Please try again.',
          'error'
        );
      }
    });
  }

  deleteBook(id: number): void {
    if (!confirm('Are you sure you want to delete this book?')) {
      return;
    }

    this.bookApi.deleteBook(id).subscribe({
      next: () => {
        this.books = this.books.filter(book => book.id !== id);
        this.showMessage('Book deleted successfully from database.');
        this.refreshBooks();
      },
      error: error => {
        console.error('Delete book error:', error);

        this.showMessage(
          error.error?.message || 'Unable to delete book.',
          'error'
        );
      }
    });
  }

  // ---------------- STUDENT MANAGEMENT ----------------

  openAddStudent(): void {
    this.editingStudentId = null;
    this.newStudent = { ...this.emptyStudent };
    this.showStudentForm = true;
  }

  editStudent(student: LibraryStudent): void {
    this.editingStudentId = student.id;

    this.newStudent = {
      studentName: student.studentName,
      mobileNumber: student.mobileNumber,
      email: student.email || '',
      department: student.department || '',
      studentClass: student.studentClass || ''
    };

    this.showStudentForm = true;
  }

  saveStudent(): void {
    const name = this.newStudent.studentName.trim();
    const mobile = this.newStudent.mobileNumber.trim();

    if (!name || !/^\d{10}$/.test(mobile)) {
      this.showMessage(
        'Enter student name and a valid 10-digit mobile number.',
        'error'
      );
      return;
    }

    const studentData: NewStudent = {
      ...this.newStudent,
      studentName: name,
      mobileNumber: mobile
    };

    if (this.editingStudentId !== null) {
      this.libraryService.updateStudent(
        this.editingStudentId,
        studentData
      );
      this.showMessage('Student details updated successfully.');
    } else {
      this.libraryService.addStudent(studentData);
      this.showMessage('Student added successfully.');
    }

    this.showStudentForm = false;
    this.editingStudentId = null;
    this.newStudent = { ...this.emptyStudent };
    this.refreshAll();
  }

  deleteStudent(id: number): void {
    if (!confirm('Are you sure you want to delete this student?')) {
      return;
    }

    this.libraryService.deleteStudent(id);
    this.refreshAll();
    this.showMessage('Student deleted successfully.');
  }

  // ---------------- EXCEL IMPORT HELPERS ----------------

  private async readExcel(file: File): Promise<unknown[][]> {
    console.log('Reading Excel file:', file.name, file.size);

    const rows = await readXlsxFile(file);

    console.log('Excel file reading completed.');
    console.log('Excel rows:', rows);

    return rows as unknown as unknown[][];
  }

  private cell(row: unknown[], index: number): string {
    return String(row[index] ?? '').trim();
  }

  // ---------------- BOOK EXCEL IMPORT ----------------

  async importBooksExcel(event: Event): Promise<void> {
    console.log('STEP 1: Book Excel import function called.');

    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    console.log('Selected file:', file);

    if (!file || this.importing) {
      console.warn('No file selected or another import is running.');
      return;
    }

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      this.showMessage('Please select an .xlsx Excel file.', 'error');
      input.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.showMessage('Excel file must be smaller than 5 MB.', 'error');
      input.value = '';
      return;
    }

    this.importing = true;

    let added = 0;
    let updated = 0;
    let skipped = 0;

    try {
      console.log('STEP 2: Starting Excel file reading.');

      const rows = await this.readExcel(file);

      console.log('STEP 3: Excel rows received:', rows);

      if (rows.length < 2) {
        this.showMessage('Excel file has no book records.', 'error');
        return;
      }

      const headers = rows[0].map(value =>
        String(value ?? '').trim().toLowerCase()
      );

      console.log('Excel headers:', headers);

      const titleIndex = headers.indexOf('title');
      const authorIndex = headers.indexOf('author');
      const categoryIndex = headers.indexOf('category');
      const isbnIndex = headers.indexOf('isbn');
      const totalIndex = headers.indexOf('total copies');
      const availableIndex = headers.indexOf('available copies');

      if (
        titleIndex < 0 ||
        authorIndex < 0 ||
        categoryIndex < 0 ||
        isbnIndex < 0 ||
        totalIndex < 0
      ) {
        console.error('Excel header validation failed:', headers);

        this.showMessage(
          'Required columns: Title, Author, Category, ISBN and Total Copies.',
          'error'
        );
        return;
      }

      const dataRows = rows.slice(1).filter(row =>
        row.some(value => String(value ?? '').trim() !== '')
      );

      console.log('STEP 4: Valid data rows found:', dataRows.length);

      if (dataRows.length === 0) {
        this.showMessage('No book records found below the header row.', 'error');
        return;
      }

      for (let i = 0; i < dataRows.length; i++) {
        const row = dataRows[i];

        this.showMessage(
          `Importing book ${i + 1} of ${dataRows.length}...`
        );

        const title = this.cell(row, titleIndex);
        const author = this.cell(row, authorIndex);
        const category = this.cell(row, categoryIndex);
        const isbn = this.cell(row, isbnIndex);

        const total = Number(row[totalIndex]);

        const available = availableIndex >= 0
          ? Number(row[availableIndex])
          : total;

        if (
          !title ||
          !author ||
          !category ||
          !isbn ||
          !Number.isInteger(total) ||
          total < 1 ||
          !Number.isInteger(available) ||
          available < 0 ||
          available > total
        ) {
          console.warn(`Skipping invalid Excel row ${i + 2}:`, row);
          skipped++;
          continue;
        }

        const bookData: NewBook = {
          title,
          author,
          category,
          isbn,
          totalCopies: total,
          availableCopies: available,
          cover: '📚'
        };

        const existing = this.books.find(book =>
          String(book.isbn || '').trim() === isbn
        );

        console.log(
          `STEP 5: Sending book ${i + 1} to backend:`,
          bookData
        );

        try {
          const request = existing
            ? this.bookApi.updateBook(existing.id, bookData)
            : this.bookApi.addBook(bookData);

          const savedBook = await firstValueFrom(
            request.pipe(timeout(15000))
          );

          console.log('Book saved successfully:', savedBook);

          if (existing) {
            updated++;
          } else {
            added++;
          }
        } catch (error) {
          console.error(`Failed to import Excel row ${i + 2}:`, error);
          skipped++;
        }
      }

      console.log('STEP 6: Refreshing books from backend.');

      this.showMessage('Refreshing imported books...');

      this.books = await firstValueFrom(
        this.bookApi.getBooks().pipe(timeout(15000))
      );

      console.log('STEP 7: Updated books:', this.books);

      this.showMessage(
        `Excel import complete: ${added} added, ${updated} updated, ${skipped} skipped.`,
        skipped > 0 ? 'error' : 'success'
      );

    } catch (error) {
      console.error('Book Excel import error:', error);

      this.showMessage(
        'Excel import failed. Check the browser Console for the exact error.',
        'error'
      );

    } finally {
      this.importing = false;
      input.value = '';
      console.log('Book Excel import process finished.');
    }
  }

  // ---------------- STUDENT EXCEL IMPORT ----------------

  async importStudentsExcel(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];

    if (!file || this.importing) return;

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      this.showMessage('Please select an .xlsx Excel file.', 'error');
      input.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      this.showMessage('Excel file must be smaller than 5 MB.', 'error');
      input.value = '';
      return;
    }

    this.importing = true;

    let added = 0;
    let updated = 0;
    let skipped = 0;

    try {
      const rows = await this.readExcel(file);

      if (rows.length < 2) {
        this.showMessage('Excel file has no student records.', 'error');
        return;
      }

      const headers = rows[0].map(value =>
        String(value ?? '').trim().toLowerCase()
      );

      const nameIndex = headers.indexOf('student name');
      const mobileIndex = headers.indexOf('mobile number');
      const emailIndex = headers.indexOf('email');
      const departmentIndex = headers.indexOf('department');
      const classIndex = headers.indexOf('class');

      if (nameIndex < 0 || mobileIndex < 0) {
        this.showMessage(
          'Required columns: Student Name and Mobile Number.',
          'error'
        );
        return;
      }

      for (const row of rows.slice(1)) {
        const studentName = this.cell(row, nameIndex);
        const mobileNumber = this.cell(row, mobileIndex);

        const email = emailIndex >= 0
          ? this.cell(row, emailIndex)
          : '';

        const department = departmentIndex >= 0
          ? this.cell(row, departmentIndex)
          : '';

        const studentClass = classIndex >= 0
          ? this.cell(row, classIndex)
          : '';

        if (!studentName || !/^\d{10}$/.test(mobileNumber)) {
          skipped++;
          continue;
        }

        const existing = this.students.find(student =>
          student.mobileNumber === mobileNumber
        );

        const studentData: NewStudent = {
          studentName,
          mobileNumber,
          email,
          department,
          studentClass
        };

        if (existing) {
          this.libraryService.updateStudent(
            existing.id,
            studentData
          );
          updated++;
        } else {
          this.libraryService.addStudent(studentData);
          added++;
        }
      }

      this.refreshAll();

      this.showMessage(
        `Student Excel import complete: ${added} added, ${updated} updated, ${skipped} skipped.`,
        skipped > 0 ? 'error' : 'success'
      );

    } catch (error) {
      console.error('Student Excel import error:', error);
      this.showMessage('Unable to read the Excel file.', 'error');

    } finally {
      this.importing = false;
      input.value = '';
    }
  }

  // ---------------- BOOK REQUESTS ----------------

  approveRequest(id: number): void {
    this.libraryService.approveRequest(id);
    this.refreshRequests();
    this.showMessage('Book request approved and issued.');
  }

  rejectRequest(id: number): void {
    this.libraryService.rejectRequest(id);
    this.refreshRequests();
    this.showMessage('Book request rejected.');
  }

  // ---------------- BOOK RETURNS ----------------

  approveReturn(id: number): void {
    this.libraryService.approveReturn(id);
    this.refreshAll();
    this.showMessage('Book return confirmed successfully.');
  }
}

  }

  // ---------------- BOOK RETURNS ----------------

  approveReturn(id: number): void {
    this.libraryService.approveReturn(id);
    this.refreshAll();
    this.showMessage('Book return confirmed successfully.');
  }
}
