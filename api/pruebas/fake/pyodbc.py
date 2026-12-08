pooling = True
def drivers(): return ["ODBC Driver 18 for SQL Server"]
class Error(Exception): pass
def connect(*a, **k): raise Error("sin base en pruebas")
class OperationalError(Error): pass
